/**
 * Der Editor: verbindet Datenmodell, Zeichnung, Maus und Tastatur.
 */
import {
  buildIndex,
  checkPlacement,
  contentBounds,
  findWord,
  fixedIndices,
  getLetter,
  newPuzzle,
  normalizeInput,
  posKey,
  pruneLetters,
  removeWord,
  setLetter,
  uid,
  wordCells,
  wordsAtClue,
  type PlacementResult,
  type Pos,
  type Puzzle,
  type Side,
  type Word,
  type WordShape,
} from '../core/model';
import { History } from '../core/history';
import { CELL, fitClue, isSplit, wordIssues } from './layout';
import { gridPatternDefs, handlePos, renderWorld, type Preview } from './render';
import { Panel, type PanelHost } from './panel';
import { downloadPuzzle, loadPuzzle, loadSettings, readPuzzleFile, savePuzzle, saveSettings, type Settings } from './storage';

// ---- Einstellungen für Einzel-Tweaks ----
const DEFAULT_ROWS = 20;
const DEFAULT_COLS = 15;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 5;
const HINT =
  'Ziehen: Wort anlegen · Klick auf Fragekästchen: auswählen · Doppelklick: Frage bearbeiten · Leertaste + Ziehen: verschieben · Strg + Mausrad: zoomen';

interface Entry {
  wordId: string;
  isNew: boolean;
  phase: 'clue' | 'letters';
  /** Indizes im Wort, die beim Tippen übersprungen werden */
  fixed: Set<number>;
}

type Drag =
  | {
      kind: 'create';
      start: Pos;
      onClue: boolean;
      half: 0 | 1;
      firstStep: Side | null;
      bent: boolean;
      shape: WordShape | null;
      result: PlacementResult | null;
    }
  | { kind: 'pan'; x: number; y: number; tx: number; ty: number }
  | { kind: 'length'; wordId: string; shape: WordShape | null; result: PlacementResult | null };

export interface Elements {
  workspace: HTMLElement;
  canvas: HTMLElement;
  svg: SVGSVGElement;
  world: SVGGElement;
  clueEditor: HTMLElement;
  clueInput: HTMLTextAreaElement;
  clueHint: HTMLElement;
  status: HTMLElement;
  stats: HTMLElement;
  zoomLabel: HTMLElement;
  panel: HTMLElement;
  sizeDialog: HTMLDialogElement;
  fileInput: HTMLInputElement;
}

export class Editor implements PanelHost {
  p: Puzzle;
  settings: Settings;
  private history = new History();
  private view = { s: 1, tx: 0, ty: 0 };
  private selWordId: string | null = null;
  private cursor: Pos | null = null;
  private entry: Entry | null = null;
  private drag: Drag | null = null;
  private spaceDown = false;
  private clueOpen = false;
  private clueOriginal = '';
  private clueRecorded = false;
  private statusTimer = 0;
  private saveTimer = 0;
  private panel: Panel;
  private lastClick: { id: string; t: number } | null = null;

  constructor(private el: Elements) {
    this.p = loadPuzzle() ?? newPuzzle(DEFAULT_ROWS, DEFAULT_COLS);
    this.settings = loadSettings();
    this.el.svg.insertAdjacentHTML('afterbegin', gridPatternDefs());
    this.panel = new Panel(el.panel, this);
    this.bind();
    this.applySettings();
    requestAnimationFrame(() => {
      this.fitView();
      this.render();
    });
  }

  // =====================================================================
  // Zeichnen
  // =====================================================================

  render(): void {
    const sel = findWord(this.p, this.selWordId);
    if (!sel) this.selWordId = null;
    const fixedKeys = new Set<string>();
    if (this.entry?.isNew && this.entry.phase === 'letters' && sel) {
      const cells = wordCells(sel);
      this.entry.fixed.forEach((i) => cells[i] && fixedKeys.add(posKey(cells[i])));
    }
    let preview: Preview | null = null;
    if (this.drag?.kind === 'create' && this.drag.shape && this.drag.result) {
      preview = { shape: this.drag.shape, ok: this.drag.result.ok, badCells: this.drag.result.badCells };
    }
    if (this.drag?.kind === 'length' && this.drag.shape && this.drag.result) {
      preview = { shape: this.drag.shape, ok: this.drag.result.ok, badCells: this.drag.result.badCells };
    }
    this.el.world.innerHTML = renderWorld({
      p: this.p,
      selWordId: this.selWordId,
      cursor: this.cursor,
      fixedKeys,
      preview,
      validate: this.settings.validate,
      extend: this.settings.extend,
      showHandle: !!sel && !this.drag && !this.entry,
    });
    this.applyTransform();
    this.panel.update();
    this.updateChrome();
    if (this.clueOpen) this.positionClueEditor();
  }

  private applyTransform(): void {
    const { s, tx, ty } = this.view;
    this.el.world.setAttribute('transform', `translate(${tx} ${ty}) scale(${s})`);
    this.el.zoomLabel.textContent = `${Math.round(s * 100)} %`;
  }

  private updateChrome(): void {
    const q = (a: string) => document.querySelector<HTMLButtonElement>(`[data-action="${a}"]`);
    q('undo')!.disabled = !this.history.canUndo;
    q('redo')!.disabled = !this.history.canRedo;
    q('delete')!.disabled = !this.selWordId;
    const n = this.p.words.length;
    const open = this.settings.validate ? this.p.words.filter((w) => wordIssues(this.p, w).length).length : 0;
    this.el.stats.textContent = `${n} ${n === 1 ? 'Wort' : 'Wörter'}${this.settings.validate && open ? ` · ${open} mit Hinweisen` : ''} · Rahmen ${this.p.frame.cols} × ${this.p.frame.rows}`;
  }

  private changed(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => savePuzzle(this.p), 250);
    this.render();
  }

  private flash(msg: string, ms = 2500): void {
    this.el.status.textContent = msg;
    this.el.status.classList.add('flash');
    clearTimeout(this.statusTimer);
    this.statusTimer = window.setTimeout(() => this.showHint(), ms);
  }

  private showHint(text = HINT): void {
    this.el.status.textContent = text;
    this.el.status.classList.remove('flash');
  }

  // =====================================================================
  // Ansicht
  // =====================================================================

  private toWorld(clientX: number, clientY: number): { x: number; y: number } {
    const r = this.el.svg.getBoundingClientRect();
    return { x: (clientX - r.left - this.view.tx) / this.view.s, y: (clientY - r.top - this.view.ty) / this.view.s };
  }

  private toCell(clientX: number, clientY: number): Pos {
    const w = this.toWorld(clientX, clientY);
    return { r: Math.floor(w.y / CELL), c: Math.floor(w.x / CELL) };
  }

  fitView(): void {
    const b = contentBounds(this.p);
    const r = this.el.svg.getBoundingClientRect();
    const w = (b.maxC - b.minC + 3) * CELL;
    const h = (b.maxR - b.minR + 3) * CELL;
    const s = clamp(Math.min(r.width / w, r.height / h), ZOOM_MIN, ZOOM_MAX);
    this.view.s = s;
    this.view.tx = r.width / 2 - ((b.minC + b.maxC + 1) / 2) * CELL * s;
    this.view.ty = r.height / 2 - ((b.minR + b.maxR + 1) / 2) * CELL * s;
    this.applyTransform();
    if (this.clueOpen) this.positionClueEditor();
  }

  zoomBy(factor: number, sx?: number, sy?: number): void {
    const r = this.el.svg.getBoundingClientRect();
    const cx = sx ?? r.width / 2;
    const cy = sy ?? r.height / 2;
    const s = clamp(this.view.s * factor, ZOOM_MIN, ZOOM_MAX);
    const k = s / this.view.s;
    this.view.tx = cx - (cx - this.view.tx) * k;
    this.view.ty = cy - (cy - this.view.ty) * k;
    this.view.s = s;
    this.applyTransform();
    if (this.clueOpen) this.positionClueEditor();
  }

  /** Ansicht verschieben, falls das Wort nicht ganz sichtbar ist. */
  private ensureVisible(w: Word): void {
    const r = this.el.svg.getBoundingClientRect();
    const cells = [w.clue, ...wordCells(w)];
    const xs = cells.map((c) => c.c * CELL * this.view.s + this.view.tx);
    const ys = cells.map((c) => c.r * CELL * this.view.s + this.view.ty);
    const size = CELL * this.view.s;
    const minX = Math.min(...xs), maxX = Math.max(...xs) + size;
    const minY = Math.min(...ys), maxY = Math.max(...ys) + size;
    const m = 16;
    if (minX >= m && maxX <= r.width - m && minY >= m && maxY <= r.height - m) return;
    this.view.tx += r.width / 2 - (minX + maxX) / 2;
    this.view.ty += r.height / 2 - (minY + maxY) / 2;
    this.applyTransform();
  }

  // =====================================================================
  // Maus
  // =====================================================================

  private bind(): void {
    const svg = this.el.svg;
    svg.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    svg.addEventListener('pointermove', (e) => this.onPointerMove(e));
    svg.addEventListener('pointerup', (e) => this.onPointerUp(e));
    svg.addEventListener('pointercancel', () => {
      this.drag = null;
      this.render();
    });
    svg.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    svg.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('resize', () => this.render());

    document.addEventListener('keydown', (e) => this.onKeyDown(e));
    document.addEventListener('keyup', (e) => {
      if (e.key === ' ') {
        this.spaceDown = false;
        this.el.canvas.classList.remove('panning');
      }
    });

    // schwebendes Frage-Textfeld
    const ta = this.el.clueInput;
    ta.addEventListener('input', () => this.onClueInput());
    ta.addEventListener('keydown', (e) => this.onClueKey(e));
    ta.addEventListener('blur', () => {
      if (this.clueOpen) this.confirmClue(false);
    });

    // Werkzeugleiste
    document.querySelectorAll<HTMLElement>('[data-action]').forEach((b) =>
      b.addEventListener('click', () => this.action(b.dataset.action!)),
    );
    document.querySelectorAll<HTMLInputElement>('[data-setting]').forEach((cb) =>
      cb.addEventListener('change', () => {
        const k = cb.dataset.setting as 'extend' | 'validate';
        this.settings[k] = cb.checked;
        saveSettings(this.settings);
        this.render();
      }),
    );
    this.el.fileInput.addEventListener('change', () => this.importFile());
  }

  private onPointerDown(e: PointerEvent): void {
    if (this.clueOpen) this.confirmClue(false);
    const svg = this.el.svg;
    if (e.button === 1 || (e.button === 0 && this.spaceDown)) {
      e.preventDefault();
      this.drag = { kind: 'pan', x: e.clientX, y: e.clientY, tx: this.view.tx, ty: this.view.ty };
      svg.setPointerCapture(e.pointerId);
      this.el.canvas.classList.add('panning');
      return;
    }
    if (e.button !== 0) return;
    const wpt = this.toWorld(e.clientX, e.clientY);

    // Längen-Anfasser
    const sel = findWord(this.p, this.selWordId);
    if (sel && !this.entry) {
      const h = handlePos(sel);
      const hit = Math.max(9, 12 / this.view.s);
      if (Math.hypot(wpt.x - h.x, wpt.y - h.y) <= hit) {
        this.drag = { kind: 'length', wordId: sel.id, shape: null, result: null };
        svg.setPointerCapture(e.pointerId);
        return;
      }
    }

    if (this.entry) this.finishEntry();

    const cell = this.toCell(e.clientX, e.clientY);
    const info = buildIndex(this.p).get(posKey(cell));
    if (info && info.letterWords.length) {
      this.placeCursor(cell);
      return;
    }
    const half = (wpt.y - cell.r * CELL < CELL / 2 ? 0 : 1) as 0 | 1;
    this.drag = {
      kind: 'create',
      start: cell,
      onClue: !!info && info.clueWords.length > 0,
      half,
      firstStep: null,
      bent: false,
      shape: null,
      result: null,
    };
    svg.setPointerCapture(e.pointerId);
  }

  private onPointerMove(e: PointerEvent): void {
    const d = this.drag;
    if (!d) {
      this.updateHoverCursor(e);
      return;
    }
    if (d.kind === 'pan') {
      this.view.tx = d.tx + e.clientX - d.x;
      this.view.ty = d.ty + e.clientY - d.y;
      this.applyTransform();
      if (this.clueOpen) this.positionClueEditor();
      return;
    }
    if (d.kind === 'length') {
      const w = findWord(this.p, d.wordId);
      if (!w) return;
      const cell = this.toCell(e.clientX, e.clientY);
      const s = wordCells({ ...w, length: 1 })[0];
      const len = Math.max(1, (w.dir === 'across' ? cell.c - s.c : cell.r - s.r) + 1);
      if (d.shape?.length !== len) {
        d.shape = { clue: w.clue, start: w.start, dir: w.dir, length: len, id: w.id };
        d.result = checkPlacement(this.p, d.shape, { extend: this.settings.extend });
        this.showDragStatus(d.result);
        this.render();
      }
      return;
    }
    // Wort aufziehen
    const cell = this.toCell(e.clientX, e.clientY);
    const dr = cell.r - d.start.r;
    const dc = cell.c - d.start.c;
    const prevKey = d.shape ? `${d.shape.start}${d.shape.dir}${d.shape.length}` : '';
    if (dr === 0 && dc === 0) {
      d.firstStep = null;
      d.bent = false;
      d.shape = null;
      d.result = null;
    } else {
      if (!d.firstStep) {
        d.firstStep = Math.abs(dc) >= Math.abs(dr) ? (dc > 0 ? 'right' : 'left') : dr > 0 ? 'below' : 'above';
      }
      d.shape = gestureToShape(d, dr, dc);
      d.result = checkPlacement(this.p, d.shape, { extend: this.settings.extend });
    }
    const newKey = d.shape ? `${d.shape.start}${d.shape.dir}${d.shape.length}` : '';
    if (newKey !== prevKey) {
      if (d.result) this.showDragStatus(d.result);
      else this.showHint();
      this.render();
    }
  }

  private onPointerUp(e: PointerEvent): void {
    const d = this.drag;
    this.drag = null;
    if (this.el.svg.hasPointerCapture(e.pointerId)) this.el.svg.releasePointerCapture(e.pointerId);
    if (!d) return;
    if (d.kind === 'pan') {
      this.el.canvas.classList.remove('panning');
      return;
    }
    if (d.kind === 'length') {
      const w = findWord(this.p, d.wordId);
      if (w && d.shape && d.result?.ok && d.shape.length !== w.length) {
        this.history.record(this.p);
        findWord(this.p, d.wordId)!.length = d.shape.length;
        pruneLetters(this.p);
        this.showHint();
        this.changed();
      } else {
        if (d.result && !d.result.ok) this.flash(d.result.reason ?? 'Nicht möglich');
        this.render();
      }
      return;
    }
    // create
    if (!d.shape) {
      // reiner Klick
      if (d.onClue) {
        const ws = wordsAtClue(this.p, d.start);
        const w = ws.length > 1 ? ws[d.half] : ws[0];
        // Doppelklick selbst erkennen (das SVG wird zwischen den Klicks neu gezeichnet)
        const now = performance.now();
        const isDouble = !!w && this.lastClick?.id === w.id && now - this.lastClick.t < 450;
        this.lastClick = w ? { id: w.id, t: now } : null;
        this.select(w?.id ?? null);
        if (isDouble && w) this.openClueEditor(w);
      } else {
        this.select(null);
      }
      return;
    }
    if (d.result?.ok) this.createWord(d.shape);
    else {
      this.flash(d.result?.reason ?? 'Nicht möglich');
      this.render();
    }
  }

  private showDragStatus(r: PlacementResult): void {
    if (r.ok) this.showHint('Loslassen, um das Wort anzulegen');
    else {
      this.el.status.textContent = r.reason ?? 'Nicht möglich';
      this.el.status.classList.add('flash');
    }
  }

  private updateHoverCursor(e: PointerEvent): void {
    if (this.spaceDown) return;
    const sel = findWord(this.p, this.selWordId);
    const cv = this.el.canvas;
    if (sel && !this.entry) {
      const wpt = this.toWorld(e.clientX, e.clientY);
      const h = handlePos(sel);
      if (Math.hypot(wpt.x - h.x, wpt.y - h.y) <= Math.max(9, 12 / this.view.s)) {
        cv.dataset.hover = sel.dir === 'across' ? 'resize-x' : 'resize-y';
        return;
      }
    }
    const info = buildIndex(this.p).get(posKey(this.toCell(e.clientX, e.clientY)));
    cv.dataset.hover = info?.letterWords.length ? 'letter' : info?.clueWords.length ? 'clue' : 'empty';
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const r = this.el.svg.getBoundingClientRect();
      this.zoomBy(Math.exp(-e.deltaY * 0.0025), e.clientX - r.left, e.clientY - r.top);
    } else {
      const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
      const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
      this.view.tx -= dx;
      this.view.ty -= dy;
      this.applyTransform();
      if (this.clueOpen) this.positionClueEditor();
    }
  }

  // =====================================================================
  // Wörter anlegen, auswählen, löschen
  // =====================================================================

  private createWord(shape: WordShape): void {
    this.history.record(this.p);
    const w: Word = { id: uid(), clue: shape.clue, start: shape.start, dir: shape.dir, length: shape.length, text: '' };
    this.p.words.push(w);
    this.selWordId = w.id;
    this.cursor = null;
    this.entry = { wordId: w.id, isNew: true, phase: 'clue', fixed: fixedIndices(this.p, w) };
    this.changed();
    this.openClueEditor(w);
  }

  private select(id: string | null): void {
    this.selWordId = id;
    this.cursor = null;
    this.render();
    this.panel.reveal(id);
  }

  /** Klick auf ein Buchstabenfeld: Cursor setzen; zweiter Klick wechselt die Richtung. */
  private placeCursor(cell: Pos): void {
    const ws = buildIndex(this.p).get(posKey(cell))?.letterWords ?? [];
    if (!ws.length) return;
    const current = findWord(this.p, this.selWordId);
    let w: Word;
    if (this.cursor && posKey(this.cursor) === posKey(cell) && ws.length > 1 && current) {
      w = ws.find((x) => x.id !== current.id) ?? ws[0];
    } else {
      w = ws.find((x) => current && x.dir === current.dir) ?? ws.find((x) => x.dir === 'across') ?? ws[0];
    }
    this.selWordId = w.id;
    this.cursor = cell;
    this.render();
    this.panel.reveal(w.id);
  }

  private deleteWord(id: string): void {
    this.history.record(this.p);
    removeWord(this.p, id);
    this.selWordId = null;
    this.cursor = null;
    this.flash('Wort gelöscht (Strg + Z macht es rückgängig)');
    this.changed();
  }

  // =====================================================================
  // Fragetext (schwebendes Textfeld)
  // =====================================================================

  private openClueEditor(w: Word): void {
    const ta = this.el.clueInput;
    this.clueOpen = true;
    this.clueOriginal = w.text;
    this.clueRecorded = !!this.entry?.isNew; // neues Wort: schon beim Anlegen gesichert
    ta.value = w.text;
    this.el.clueEditor.hidden = false;
    this.positionClueEditor();
    this.updateClueHint(w);
    ta.focus();
    ta.select();
  }

  private positionClueEditor(): void {
    const w = findWord(this.p, this.selWordId);
    if (!w) return;
    const ed = this.el.clueEditor;
    const r = this.el.svg.getBoundingClientRect();
    const size = CELL * this.view.s;
    const x = w.clue.c * size + this.view.tx;
    const y = w.clue.r * size + this.view.ty;
    const edW = ed.offsetWidth || 240;
    const edH = ed.offsetHeight || 110;
    let top = y - edH - 10;
    if (top < 8) top = y + size + 10;
    const left = clamp(x + size / 2 - edW / 2, 8, Math.max(8, r.width - edW - 8));
    ed.style.left = `${left}px`;
    ed.style.top = `${top}px`;
  }

  private onClueInput(): void {
    const w = findWord(this.p, this.selWordId);
    if (!w) return;
    if (!this.clueRecorded) {
      this.history.record(this.p);
      this.clueRecorded = true;
    }
    w.text = this.el.clueInput.value;
    this.updateClueHint(w);
    this.changed();
  }

  private updateClueHint(w: Word): void {
    const fit = fitClue(w.text, isSplit(this.p, w));
    const fitMsg = !w.text.trim() ? '' : fit.overflow ? '<b class="warn">passt nicht ins Kästchen</b> · ' : '';
    const next = this.entry?.isNew ? 'Enter/Tab: weiter zu den Buchstaben' : 'Enter: fertig · Tab: zu den Buchstaben';
    const escTxt = this.entry?.isNew ? 'Esc: Wort verwerfen' : 'Esc: abbrechen';
    this.el.clueHint.innerHTML = `${fitMsg}${next} · Shift+Enter: Zeilenumbruch · <code>|</code> = Trennstelle · ${escTxt}`;
  }

  private onClueKey(e: KeyboardEvent): void {
    const w = findWord(this.p, this.selWordId);
    if (!w) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (this.entry?.isNew) this.discardNew();
      else {
        w.text = this.clueOriginal;
        if (this.clueRecorded) this.history.drop();
        this.closeClueEditor();
        this.changed();
      }
      return;
    }
    if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
      e.preventDefault();
      this.confirmClue(e.key === 'Tab' || !!this.entry?.isNew);
    }
  }

  private closeClueEditor(): void {
    this.clueOpen = false;
    this.el.clueEditor.hidden = true;
    if (document.activeElement === this.el.clueInput) this.el.clueInput.blur();
    this.el.canvas.focus({ preventScroll: true });
  }

  /** Frage übernehmen; optional weiter zu den Buchstaben. */
  private confirmClue(toLetters: boolean): void {
    const w = findWord(this.p, this.selWordId);
    this.closeClueEditor();
    if (!w) return;
    if (toLetters) this.startLetters(w);
    else if (this.entry) this.finishEntry();
    else this.render();
  }

  // =====================================================================
  // Buchstaben eintippen
  // =====================================================================

  private startLetters(w: Word): void {
    const cells = wordCells(w);
    if (this.entry?.isNew) {
      this.entry.phase = 'letters';
      this.entry.fixed = fixedIndices(this.p, w);
      const first = cells.findIndex((_, i) => !this.entry!.fixed.has(i));
      if (first < 0) {
        this.finishEntry();
        return;
      }
      this.cursor = cells[first];
    } else {
      this.cursor = cells[0];
    }
    this.selWordId = w.id;
    this.render();
  }

  private finishEntry(): void {
    if (this.clueOpen) this.closeClueEditor();
    this.entry = null;
    this.cursor = null;
    this.render();
  }

  /** Esc während des Anlegens: neues Wort komplett verwerfen. */
  private discardNew(): void {
    this.closeClueEditor();
    const prev = this.history.drop();
    if (prev) this.p = prev;
    this.entry = null;
    this.cursor = null;
    this.selWordId = null;
    this.flash('Neues Wort verworfen');
    this.changed();
  }

  private typeLetters(s: string): void {
    const w = findWord(this.p, this.selWordId);
    if (!w || !this.cursor) return;
    if (!this.entry?.isNew) this.history.record(this.p);
    for (const ch of s) {
      const cells = wordCells(w);
      const i = cells.findIndex((c) => posKey(c) === posKey(this.cursor!));
      if (i < 0) return;
      setLetter(this.p, cells[i], ch);
      const j = this.nextIndex(w, i, +1);
      if (j === null) {
        if (this.entry?.isNew) {
          this.finishEntry();
          this.changed();
          return;
        }
        break; // am Wortende stehen bleiben
      }
      this.cursor = cells[j];
    }
    this.changed();
  }

  /** Nächstes/vorheriges Feld; beim Anlegen werden fixe Felder übersprungen. */
  private nextIndex(w: Word, i: number, step: 1 | -1): number | null {
    const fixed = this.entry?.isNew ? this.entry.fixed : new Set<number>();
    for (let j = i + step; j >= 0 && j < w.length; j += step) if (!fixed.has(j)) return j;
    return null;
  }

  private backspace(): void {
    const w = findWord(this.p, this.selWordId);
    if (!w || !this.cursor) return;
    const cells = wordCells(w);
    const i = cells.findIndex((c) => posKey(c) === posKey(this.cursor!));
    const fixed = this.entry?.isNew ? this.entry.fixed : new Set<number>();
    if (!this.entry?.isNew) this.history.record(this.p);
    if (getLetter(this.p, cells[i]) && !fixed.has(i)) {
      setLetter(this.p, cells[i], '');
    } else {
      const j = this.nextIndex(w, i, -1);
      if (j === null) return;
      setLetter(this.p, cells[j], '');
      this.cursor = cells[j];
    }
    this.changed();
  }

  private moveCursor(dr: number, dc: number): void {
    if (!this.cursor) return;
    const n = { r: this.cursor.r + dr, c: this.cursor.c + dc };
    const ws = buildIndex(this.p).get(posKey(n))?.letterWords ?? [];
    if (!ws.length) return;
    const axis = dc !== 0 ? 'across' : 'down';
    const cur = findWord(this.p, this.selWordId);
    const w = ws.find((x) => x.dir === axis) ?? ws.find((x) => cur && x.id === cur.id) ?? ws[0];
    if (this.entry) this.finishEntry();
    this.selWordId = w.id;
    this.cursor = n;
    this.render();
    this.panel.reveal(w.id);
  }

  // =====================================================================
  // Tastatur
  // =====================================================================

  private onKeyDown(e: KeyboardEvent): void {
    const t = e.target as HTMLElement;
    const typing = t instanceof HTMLTextAreaElement || t instanceof HTMLInputElement;
    if (this.el.sizeDialog.open) return;

    if ((e.ctrlKey || e.metaKey) && !typing) {
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); this.action('undo'); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); this.action('redo'); }
      else if (k === '0') { e.preventDefault(); this.fitView(); }
      return;
    }
    if (typing) return;

    if (e.key === ' ') {
      e.preventDefault();
      if (!this.spaceDown) {
        this.spaceDown = true;
        this.el.canvas.classList.add('panning');
      }
      return;
    }
    if (e.key === 'Escape') {
      if (this.entry?.isNew) this.discardNew();
      else this.select(null);
      return;
    }

    if (this.cursor) {
      if (e.key === 'Backspace') { e.preventDefault(); this.backspace(); return; }
      if (e.key === 'Delete') {
        e.preventDefault();
        this.history.record(this.p);
        setLetter(this.p, this.cursor, '');
        this.changed();
        return;
      }
      const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      if (arrows[e.key]) { e.preventDefault(); this.moveCursor(...arrows[e.key]); return; }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (this.entry) this.finishEntry();
        else { this.cursor = null; this.render(); }
        return;
      }
      if (e.key.length === 1 && !e.altKey) {
        const s = normalizeInput(e.key);
        if (s) { e.preventDefault(); this.typeLetters(s); }
      }
      return;
    }

    const sel = findWord(this.p, this.selWordId);
    if (sel) {
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.deleteWord(sel.id); return; }
      if (e.key === 'Enter') { e.preventDefault(); this.openClueEditor(sel); return; }
      if (e.key === 'Tab') { e.preventDefault(); this.startLetters(sel); return; }
    }
  }

  // =====================================================================
  // Werkzeugleiste
  // =====================================================================

  action(a: string): void {
    switch (a) {
      case 'undo':
      case 'redo': {
        if (this.entry || this.clueOpen) this.finishEntry();
        const p = a === 'undo' ? this.history.undo(this.p) : this.history.redo(this.p);
        if (p) {
          this.p = p;
          this.cursor = null;
          this.changed();
        }
        break;
      }
      case 'delete':
        if (this.selWordId) this.deleteWord(this.selWordId);
        break;
      case 'zoom-in':
        this.zoomBy(1.2);
        break;
      case 'zoom-out':
        this.zoomBy(1 / 1.2);
        break;
      case 'fit':
        this.fitView();
        break;
      case 'panel':
        this.settings.panelOpen = !this.settings.panelOpen;
        saveSettings(this.settings);
        this.applySettings();
        break;
      case 'new':
        this.openSizeDialog('new');
        break;
      case 'frame':
        this.openSizeDialog('frame');
        break;
      case 'save':
        downloadPuzzle(this.p);
        this.flash('Rätsel als Datei gespeichert');
        break;
      case 'open':
        this.el.fileInput.click();
        break;
    }
  }

  private applySettings(): void {
    document.querySelectorAll<HTMLInputElement>('[data-setting]').forEach((cb) => {
      cb.checked = this.settings[cb.dataset.setting as 'extend' | 'validate'];
    });
    this.el.workspace.classList.toggle('panel-open', this.settings.panelOpen);
    document.querySelector('[data-action="panel"]')?.classList.toggle('active', this.settings.panelOpen);
    // Größe der Zeichenfläche ändert sich – Ansicht stabil halten
    requestAnimationFrame(() => this.render());
  }

  private openSizeDialog(mode: 'new' | 'frame'): void {
    const d = this.el.sizeDialog;
    const cols = d.querySelector<HTMLInputElement>('#size-cols')!;
    const rows = d.querySelector<HTMLInputElement>('#size-rows')!;
    d.querySelector('#size-title')!.textContent = mode === 'new' ? 'Neues Rätsel' : 'Rahmengröße ändern';
    d.querySelector('#size-note')!.textContent =
      mode === 'new'
        ? 'Das aktuelle Rätsel wird ersetzt. Rückgängig ist möglich, sicherer ist vorher „Speichern“.'
        : 'Der Rahmen zeigt die Zielgröße. Wörter außerhalb bleiben erhalten.';
    cols.value = String(mode === 'new' ? DEFAULT_COLS : this.p.frame.cols);
    rows.value = String(mode === 'new' ? DEFAULT_ROWS : this.p.frame.rows);
    d.returnValue = '';
    d.onclose = () => {
      if (d.returnValue !== 'ok') return;
      const c = clamp(Math.round(+cols.value || DEFAULT_COLS), 3, 80);
      const r = clamp(Math.round(+rows.value || DEFAULT_ROWS), 3, 80);
      if (this.entry || this.clueOpen) this.finishEntry();
      this.history.record(this.p);
      if (mode === 'new') {
        this.p = newPuzzle(r, c);
        this.selWordId = null;
        this.cursor = null;
      } else {
        this.p.frame = { rows: r, cols: c };
      }
      this.changed();
      this.fitView();
    };
    d.showModal();
    cols.select();
  }

  private async importFile(): Promise<void> {
    const f = this.el.fileInput.files?.[0];
    this.el.fileInput.value = '';
    if (!f) return;
    try {
      const p = await readPuzzleFile(f);
      if (this.entry || this.clueOpen) this.finishEntry();
      this.history.record(this.p);
      this.p = p;
      this.selWordId = null;
      this.cursor = null;
      this.changed();
      this.fitView();
      this.flash(`„${f.name}“ geöffnet`);
    } catch {
      this.flash('Diese Datei konnte nicht geöffnet werden');
    }
  }

  // =====================================================================
  // PanelHost
  // =====================================================================

  getPuzzle = () => this.p;
  getSelectedId = () => this.selWordId;
  getValidate = () => this.settings.validate;
  getOnlyIncomplete = () => this.settings.onlyIncomplete;
  setOnlyIncomplete = (v: boolean) => {
    this.settings.onlyIncomplete = v;
    saveSettings(this.settings);
    this.render();
  };
  jumpToWord = (id: string) => {
    const w = findWord(this.p, id);
    if (!w) return;
    if (this.entry || this.clueOpen) this.finishEntry();
    this.selWordId = id;
    this.cursor = wordCells(w)[0];
    this.ensureVisible(w);
    this.render();
    this.el.canvas.focus({ preventScroll: true });
  };
  beginClueEdit = (id: string) => {
    this.history.record(this.p);
    if (this.selWordId !== id) {
      this.selWordId = id;
      this.cursor = null;
    }
  };
  setClueText = (id: string, text: string) => {
    const w = findWord(this.p, id);
    if (!w) return;
    w.text = text;
    this.changed();
  };
}

/**
 * Zieh-Geste → Wortform. Die Form des Zugs bestimmt den Pfeil:
 * gerade ziehen = gerader Pfeil, nach dem ersten Feld abbiegen = geknickter Pfeil.
 */
function gestureToShape(d: { start: Pos; firstStep: Side | null; bent: boolean }, dr: number, dc: number): WordShape {
  const clue = d.start;
  switch (d.firstStep) {
    case 'right':
      // erst rechts, dann nach unten abbiegen → beginnt rechts, läuft nach unten
      if (d.bent) { if (dc <= 1 && dr <= 0) d.bent = false; }
      else if (dr >= 1 && dc <= 1) d.bent = true;
      return d.bent
        ? { clue, start: 'right', dir: 'down', length: Math.max(1, dr + 1) }
        : { clue, start: 'right', dir: 'across', length: Math.max(1, dc) };
    case 'below':
      // erst runter, dann rechts abbiegen → beginnt darunter, läuft nach rechts
      if (d.bent) { if (dr <= 1 && dc <= 0) d.bent = false; }
      else if (dc >= 1 && dr <= 1) d.bent = true;
      return d.bent
        ? { clue, start: 'below', dir: 'across', length: Math.max(1, dc + 1) }
        : { clue, start: 'below', dir: 'down', length: Math.max(1, dr) };
    case 'above':
      // erst hoch, dann rechts → beginnt darüber, läuft nach rechts
      return { clue, start: 'above', dir: 'across', length: Math.max(1, dc + 1) };
    case 'left':
    default:
      // erst links, dann runter → beginnt links, läuft nach unten
      return { clue, start: 'left', dir: 'down', length: Math.max(1, dr + 1) };
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
