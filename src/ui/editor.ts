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
  growFrame,
  placeWithMerge,
  type MergeResult,
  wordBounds,
  solutionLength,
  solutionRowCells,
  type Solution,
  wordLetters,
  isComplete,
  minFrame,
  inFrame,
  translate,
  FRAME_FIXED_MSG,
  type Frame,
  type Mode,
  type BlockStyle,
  type FillMode,
  type PlacementResult,
  type Pos,
  type Puzzle,
  type Side,
  type Word,
  type WordShape,
} from '../core/model';
import { History } from '../core/history';
import { autoAssign, candidatesFor, solutionStatus } from '../core/solution';
import { autoFilled, explicitBlocked, fillOf, pruneBlocked, toggleBlocked } from '../core/fill';
import { clueOptions, extendRunShape, forcedClueCells, frameStats, isClosed, openRuns, type ForcedCell, type FrameStats, type Run } from '../core/analysis';
import { collectLetters, isClip, makeClip, placeGroup, without, type Clip, type GroupResult } from '../core/group';
import { CELL, fitClue, isSplit, loadHyphenation, wordIssues } from './layout';
import { LOCK_POS, solutionRowFor, frameHandles, gridPatternDefs, handlePos, renderWorld, type FrameBox, type FrameEdge, type Preview, type Proposal } from './render';
import { Panel, type PanelHost } from './panel';
import { SuggestBar, type SuggestState } from './suggest';
import { SolutionPanel } from './solutionPanel';
import { ClueSuggestions } from './clueSuggest';
import { generate, parseList } from '../core/generator';
import { autoCellMm, buildPdf, buildSvg, downloadBlob, downloadPdf, maxFitMm, printArea, renderPng } from './pdf';
import type { Entry as DictEntry } from '../core/dictionary';
import { downloadPuzzle, loadPuzzle, loadSettings, readPuzzleFile, savePuzzle, saveSettings, type Settings } from './storage';

// ---- Einstellungen für Einzel-Tweaks ----
const DEFAULT_ROWS = 20;
const DEFAULT_COLS = 15;
const DEFAULT_MODE: Mode = 'free'; // neue Rätsel starten frei – Rechteck ist ein bewusster Schritt
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 5;
const LETTER_HINT = 'Buchstaben tippen · Leertaste/Tab: Feld überspringen · Shift+Tab: zurück · Enter: fertig · Esc: Wort verwerfen';
const SELECT_HINT = 'Am markierten Fragekästchen ziehen oder Pfeiltasten: verschieben · Entf: löschen · Strg + C / X / V · Esc: Auswahl aufheben';
const HINT =
  'Ziehen: Wort anlegen · Klick auf Fragekästchen: auswählen · Doppelklick: Frage bearbeiten · Doppelklick auf leeres Feld: sperren · Leertaste + Ziehen: verschieben · Strg + Mausrad: zoomen';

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
      /** Start auf einem „+“: Reihe nach hinten verlängern */
      run?: Run;
      /** Nachbarwörter, die beim Ablegen mitwachsen */
      merge?: MergeResult;
    }
  | {
      kind: 'move';
      start: Pos;
      half: 0 | 1;
      /** angeklicktes Wort (für reinen Klick ohne Verschieben) */
      clickedId: string;
      base: Puzzle;
      words: Word[];
      letters: Record<string, string>;
      dr: number;
      dc: number;
      result: GroupResult | null;
    }
  | { kind: 'marquee'; a: { x: number; y: number }; b: { x: number; y: number }; start: Pos; half: 0 | 1; ids: Set<string> }
  | { kind: 'pan'; x: number; y: number; tx: number; ty: number }
  | { kind: 'length'; wordId: string; shape: WordShape | null; result: PlacementResult | null; merge?: MergeResult }
  | { kind: 'frame'; edge: FrameEdge; frame: FrameBox }
  | { kind: 'solrow'; start: Pos; orig: Pos; ok: boolean; bad: Pos[] }
  | { kind: 'solbelow'; a: { x: number; y: number }; orig: { x: number; y: number }; moved: boolean };

/** Boolesche Einstellungen, die per Schalter (data-setting) geändert werden. */
type BoolSetting = 'validate' | 'progress' | 'openRuns' | 'autoClue' | 'forced';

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
  progress: HTMLElement;
  helpersMenu: HTMLElement;
  suggest: HTMLElement;
  sizeDialog: HTMLDialogElement;
  fileInput: HTMLInputElement;
}

export class Editor implements PanelHost {
  p: Puzzle;
  settings: Settings;
  private history = new History();
  private view = { s: 1, tx: 0, ty: 0 };
  private selWordId: string | null = null;
  /** alle markierten Wörter (enthält selWordId) */
  private selIds = new Set<string>();
  private clip: Clip | null = null;
  private lastCell: Pos | null = null;
  private pasteTimer = 0;
  private suggest: SuggestBar;
  /** Wort, für das Vorschläge trotz 0 bekannter Buchstaben angefordert wurden */
  private sugExpandedFor: string | null = null;
  private ghost: { pos: Pos; ch: string }[] = [];
  private solPanel: SolutionPanel;
  /** Modus „Felder wählen“ fürs Lösungswort */
  /** Lösungswort: Index des Buchstabens, dem gerade ein Feld zugeordnet wird */
  private solActive: number | null = null;
  private solCandidates: Pos[] = [];
  private clueSug: ClueSuggestions;
  private genUsed = false;
  private cursor: Pos | null = null;
  private entry: Entry | null = null;
  private drag: Drag | null = null;
  private spaceDown = false;
  private clueOpen = false;
  private clueOriginal = '';
  private clueRecorded = false;
  private statusTimer = 0;
  private flashUntil = 0;
  private saveTimer = 0;
  private panel: Panel;
  private lastClick: { id: string; t: number } | null = null;
  private proposals: Proposal[] = [];
  /** Pflicht-Fragekästchen (wird bei jedem Zeichnen neu berechnet) */
  private forced: ForcedCell[] = [];
  /** Leertaste wurde während des Haltens zum Verschieben benutzt */
  private spacePanned = false;
  /** Rechteck-Modus: Schloss aufgesperrt → Rahmen auch links/oben veränderbar */
  private frameUnlocked = false;
  private lockHover = false;
  private forcedHover = false;

  constructor(private el: Elements) {
    this.p = loadPuzzle() ?? newPuzzle(DEFAULT_ROWS, DEFAULT_COLS, DEFAULT_MODE);
    this.settings = loadSettings();
    this.el.svg.insertAdjacentHTML('afterbegin', gridPatternDefs());
    this.panel = new Panel(el.panel, this);
    this.clueSug = new ClueSuggestions(() => {
      const w = findWord(this.p, this.selWordId);
      if (this.clueOpen && w) this.updateClueSugs(w);
    });
    this.el.clueEditor.querySelector('#clue-sugs')!.addEventListener('pointerdown', (e) => e.preventDefault());
    this.el.clueEditor.querySelector('#clue-sugs')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-text]');
      if (!b) return;
      this.el.clueInput.value = b.dataset.text!;
      this.onClueInput();
      // „…“ zum Weiterschreiben: Cursor davor setzen
      const i = this.el.clueInput.value.indexOf('…');
      if (i >= 0) this.el.clueInput.setSelectionRange(i, i + 1);
      this.el.clueInput.focus();
    });
    this.solPanel = new SolutionPanel(el.panel, {
      getPuzzle: () => this.p,
      updateSolution: (fn, record) => this.updateSolution(fn, record),
      enableSolution: (on) => this.enableSolution(on),
      activeIndex: () => this.solActive,
      setActive: (i) => this.setSolActive(i),
      autoAssign: () => this.autoAssignSolution(),
      undoRedo: (redo) => this.action(redo ? 'redo' : 'undo'),
      jumpToCell: (pos) => this.ensureVisibleCell(pos), // nur hinscrollen, keine Auswahl
    });
    this.suggest = new SuggestBar(el.suggest, {
      pick: (e) => this.pickSuggestion(e),
      hover: (e) => this.hoverSuggestion(e),
      expand: () => {
        this.sugExpandedFor = this.selWordId;
        this.render();
      },
      setLength: (len) => this.setWordLength(len),
      dictionaryReady: () => this.render(),
    });
    this.bind();
    this.applySettings();
    requestAnimationFrame(() => {
      this.fitView();
      this.render();
    });
    loadHyphenation(() => this.render());
  }

  // =====================================================================
  // Zeichnen
  // =====================================================================

  render(): void {
    const sel = findWord(this.p, this.selWordId);
    if (!sel) this.setSingle(null);
    for (const id of [...this.selIds]) if (!findWord(this.p, id)) this.selIds.delete(id);
    if (this.selWordId) this.selIds.add(this.selWordId);
    // Lösungswort: passende Felder für den aktiven Buchstaben
    const sol = this.p.solution;
    if (this.solActive !== null && (!sol || this.solActive >= sol.target.length)) this.solActive = null;
    this.solCandidates = this.solActive !== null ? candidatesFor(this.p, sol!.target[this.solActive], this.solActive) : [];
    const sug = this.suggestState();
    if (!sug) this.ghost = [];
    const fixedKeys = new Set<string>();
    if (this.entry?.isNew && this.entry.phase === 'letters' && sel) {
      const cells = wordCells(sel);
      this.entry.fixed.forEach((i) => cells[i] && fixedKeys.add(posKey(cells[i])));
    }
    let preview: Preview | null = null;
    if (this.drag?.kind === 'create' && this.drag.shape && this.drag.result) {
      const extra: Pos[] = [];
      for (const x of this.drag.merge?.ok ? this.drag.merge.extended : []) {
        const w = findWord(this.p, x.id);
        if (w) extra.push(...wordCells({ ...w, length: x.to }).slice(x.from));
      }
      preview = { shape: this.drag.shape, ok: this.drag.result.ok, badCells: this.drag.result.badCells, extraCells: extra };
    }
    if (this.drag?.kind === 'length' && this.drag.shape && this.drag.result) {
      const extra: Pos[] = [];
      for (const x of this.drag.merge?.ok ? this.drag.merge.extended : []) {
        const ew = findWord(this.p, x.id);
        if (ew) extra.push(...wordCells({ ...ew, length: x.to }).slice(x.from));
      }
      preview = { shape: this.drag.shape, ok: this.drag.result.ok, badCells: this.drag.result.badCells, extraCells: extra };
    }
    const rect = this.p.mode === 'rect';
    // Rechteck-Hilfen
    this.proposals =
      rect && this.settings.openRuns
        ? openRuns(this.p).map((run: Run) => ({ run, option: clueOptions(this.p, run)[0] ?? null }))
        : [];
    const stats = rect && this.settings.progress ? frameStats(this.p) : null;
    this.forced = rect && this.settings.forced ? forcedClueCells(this.p) : [];
    // Rahmen-Vorschau: beim Ziehen am Rahmen oder wenn ein Wort rechts/unten hinausragt
    let framePreview: FrameBox | null = null;
    if (this.drag?.kind === 'frame') framePreview = this.drag.frame;
    else if (rect && preview?.ok) {
      const g = { ...this.p, words: [...this.p.words, { ...preview.shape, id: '_', text: '' }] };
      const b = wordBounds(g)!;
      const top = Math.min(0, b.minR);
      const left = Math.min(0, b.minC);
      const bottom = Math.max(this.p.frame.rows, b.maxR + 1);
      const right = Math.max(this.p.frame.cols, b.maxC + 1);
      if (top < 0 || left < 0 || bottom > this.p.frame.rows || right > this.p.frame.cols) {
        framePreview = { top, left, rows: bottom - top, cols: right - left };
      }
    }
    const reason =
      this.drag && (this.drag.kind === 'create' || this.drag.kind === 'length') ? this.drag.result?.reason : undefined;
    // Verschieben / Auswahlrechteck
    const mv = this.drag?.kind === 'move' && this.drag.result ? this.drag : null;
    const mq = this.drag?.kind === 'marquee' ? this.drag : null;
    const shownIds = mv ? new Set(mv.words.map((w) => w.id)) : mq ? mq.ids : this.selIds;
    this.el.world.innerHTML = renderWorld({
      p: mv ? mv.result!.puzzle : this.p,
      selWordId: this.selWordId,
      selIds: shownIds,
      moveBad: mv ? mv.result!.bad : [],
      conflicts: mv ? mv.result!.conflicts : [],
      ghost: this.ghost,
      forced: this.forced,
      solCandidates: this.solCandidates,
      solActiveCell: this.solActive !== null ? (sol?.cells[this.solActive] ?? null) : null,
      moveBadExtra: this.drag?.kind === 'solrow' ? this.drag.bad : [],
      marquee: mq
        ? { x: Math.min(mq.a.x, mq.b.x), y: Math.min(mq.a.y, mq.b.y), w: Math.abs(mq.a.x - mq.b.x), h: Math.abs(mq.a.y - mq.b.y) }
        : null,
      cursor: this.cursor,
      fixedKeys,
      preview,
      validate: this.settings.validate,
      showHandle: !!sel && this.selIds.size <= 1 && !this.drag && !this.entry,
      holes: stats?.holes ?? null,
      proposals: this.proposals,
      framePreview,
      frameFlash: reason === FRAME_FIXED_MSG,
      frameUnlocked: this.frameUnlocked,
      showFrameHandles: !this.entry && this.drag?.kind !== 'create',
    });
    this.applyTransform();
    this.updateProgress(stats);
    this.solPanel.update();
    this.el.canvas.classList.toggle('sol-picking', this.solActive !== null);
    this.suggest.update(sug);
    this.panel.update();
    this.updateChrome();
    if (this.clueOpen) this.positionClueEditor();
  }

  private applyTransform(): void {
    const { s, tx, ty } = this.view;
    this.el.world.setAttribute('transform', `translate(${tx} ${ty}) scale(${s})`);
    this.el.zoomLabel.textContent = `${Math.round(s * 100)} %`;
  }

  // =====================================================================
  // Wortvorschläge
  // =====================================================================

  /** Vorschläge nur für das gerade bearbeitete, unvollständige Wort. */
  private suggestState(): SuggestState | null {
    const w = findWord(this.p, this.selWordId);
    if (!w || this.drag || this.selIds.size > 1) return null;
    if (!this.cursor && !this.entry) return null;
    const pattern = wordLetters(this.p, w);
    if (pattern.every((l) => l)) return null;
    const known = pattern.filter(Boolean).length;
    const collapsed = known === 0 && this.sugExpandedFor !== w.id;
    // Position: unter einem waagrechten Wort, rechts neben einem senkrechten
    const cells = wordCells(w);
    const size = CELL * this.view.s;
    const r = this.el.svg.getBoundingClientRect();
    const sx = (c: number) => c * size + this.view.tx;
    const sy = (rr: number) => rr * size + this.view.ty;
    // Seite wählen, auf der die Leiste am wenigsten Felder verdeckt
    const bw = 214;
    const bh = this.el.suggest.offsetHeight || 320;
    const first = cells[0];
    const last = cells[cells.length - 1];
    const options =
      w.dir === 'across'
        ? [
            { x: sx(first.c), y: sy(first.r + 1) + 8 }, // darunter
            { x: sx(first.c), y: sy(first.r) - bh - 8 }, // darüber
          ]
        : [
            { x: sx(first.c + 1) + 8, y: sy(first.r) }, // rechts
            { x: sx(first.c) - bw - 8, y: sy(first.r) }, // links
          ];
    const idx = buildIndex(this.p);
    const covered = (o: { x: number; y: number }) => {
      let n = 0;
      const c0 = Math.floor((o.x - this.view.tx) / size);
      const c1 = Math.floor((o.x + bw - this.view.tx) / size);
      const r0 = Math.floor((o.y - this.view.ty) / size);
      const r1 = Math.floor((o.y + bh - this.view.ty) / size);
      for (let rr = r0; rr <= r1; rr++) for (let cc = c0; cc <= c1; cc++) if (idx.has(`${rr},${cc}`)) n++;
      // außerhalb des sichtbaren Bereichs zählt als schlecht
      if (o.x < 0 || o.y < 0 || o.x + bw > r.width || o.y + bh > r.height) n += 1000;
      return n;
    };
    void last;
    const best = options.reduce((a, b) => (covered(b) < covered(a) ? b : a));
    const x = clamp(best.x, 8, Math.max(8, r.width - bw - 8));
    const y = clamp(best.y, 8, Math.max(8, r.height - 120));
    // bereits verwendete Wörter nicht nochmal vorschlagen
    const exclude = new Set<string>();
    for (const o of this.p.words) if (o.id !== w.id && isComplete(this.p, o)) exclude.add(wordLetters(this.p, o).join(''));
    // andere Längen, für die es Treffer gibt und die Platz haben
    const alts: { len: number; count: number }[] = [];
    if (this.suggest.dict && !collapsed) {
      for (let len = Math.max(2, w.length - 3); len <= w.length + 3; len++) {
        if (len === w.length) continue;
        const shape = { clue: w.clue, start: w.start, dir: w.dir, length: len, id: w.id };
        if (!checkPlacement(this.p, shape, { frameUnlocked: this.frameUnlocked }).ok) continue;
        const pat = wordCells(shape).map((c) => getLetter(this.p, c));
        const count = this.suggest.dict.has(pat, exclude);
        if (count) alts.push({ len, count });
      }
    }
    return { wordId: w.id, pattern, x, y, collapsed, keys: !!this.cursor, exclude, alts };
  }

  private pickSuggestion(e: DictEntry): void {
    const w = findWord(this.p, this.selWordId);
    if (!w) return;
    const cells = wordCells(w);
    if (!this.entry?.isNew) this.history.record(this.p);
    cells.forEach((c, i) => {
      if (!getLetter(this.p, c)) setLetter(this.p, c, e.letters[i]);
    });
    this.ghost = [];
    this.flash(`„${e.display}“ übernommen`);
    if (this.entry?.isNew && this.entry.phase === 'letters') {
      this.finishEntry();
      this.changed();
    } else {
      if (!this.entry) this.cursor = null;
      this.changed();
    }
  }

  private hoverSuggestion(e: DictEntry | null): void {
    const w = findWord(this.p, this.selWordId);
    this.ghost = [];
    if (e && w) {
      wordCells(w).forEach((c, i) => {
        if (!getLetter(this.p, c)) this.ghost.push({ pos: c, ch: e.letters[i] });
      });
    }
    this.render();
  }

  /** „Auch mit n Buchstaben“ */
  private setWordLength(len: number): void {
    const w = findWord(this.p, this.selWordId);
    if (!w) return;
    if (!this.entry?.isNew) this.history.record(this.p);
    w.length = len;
    pruneLetters(this.p);
    this.normalizeRect();
    const cells = wordCells(w);
    if (this.entry?.isNew) this.entry.fixed = fixedIndices(this.p, w);
    if (this.cursor && !cells.some((c) => c.r === this.cursor!.r && c.c === this.cursor!.c)) {
      this.cursor = cells.find((c) => !getLetter(this.p, c)) ?? cells[0];
    }
    this.changed();
  }

  private updateProgress(st: FrameStats | null): void {
    const el = this.el.progress;
    el.hidden = !st;
    if (!st) return;
    const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
    const open = this.proposals.length;
    el.innerHTML = `
      <div class="prog-row"><span>Gefüllt</span><b>${pct(st.filled, st.total)} %</b></div>
      <div class="prog-bar"><i style="width:${pct(st.filled, st.total)}%"></i></div>
      <div class="prog-row"><span>Doppelt geprüft</span><b>${pct(st.checked, st.letters)} %</b></div>
      <div class="prog-row"><span>Löcher</span><b>${st.holes.length}</b></div>
      ${this.settings.openRuns ? `<div class="prog-row"><span>Offene Reihen</span><b>${open}</b></div>` : ''}
      ${this.settings.forced ? `<div class="prog-row"><span>Pflicht-Fragekästchen</span><b>${this.forced.length}</b></div>` : ''}`;
  }

  private updateChrome(): void {
    const q = (a: string) => document.querySelector<HTMLButtonElement>(`[data-action="${a}"]`);
    q('mode-free')!.classList.toggle('on', this.p.mode === 'free');
    q('mode-rect')!.classList.toggle('on', this.p.mode === 'rect');
    this.el.helpersMenu.classList.toggle('free-mode', this.p.mode === 'free');
    const fill = fillOf(this.p);
    this.fillMenu.querySelectorAll<HTMLButtonElement>('[data-fill-style]').forEach((b) => b.classList.toggle('on', b.dataset.fillStyle === fill.style));
    this.fillMenu.querySelectorAll<HTMLInputElement>('input[name="fill-auto"]').forEach((r) => (r.checked = r.value === fill.auto));
    this.fillMenu.classList.toggle('rect-mode', this.p.mode === 'rect');
    q('undo')!.disabled = !this.history.canUndo;
    q('redo')!.disabled = !this.history.canRedo;
    q('delete')!.disabled = this.selIds.size === 0;
    const n = this.p.words.length;
    const open = this.settings.validate ? this.p.words.filter((w) => wordIssues(this.p, w).length).length : 0;
    this.el.stats.textContent = `${n} ${n === 1 ? 'Wort' : 'Wörter'}${this.settings.validate && open ? ` · ${open} mit Hinweisen` : ''} · Rahmen ${this.p.frame.cols} × ${this.p.frame.rows}`;
  }

  /** Liegt der Punkt auf der Lösungszeile unter dem Rätsel? */
  private solBelowHit(pt: { x: number; y: number }): boolean {
    if (this.p.solution?.display !== 'below') return false;
    const row = solutionRowFor(this.p);
    if (!row || !row.boxes.length) return false;
    const xs = row.boxes.map((b) => b.x);
    const x0 = Math.min(...xs, row.label ? row.label.x : Infinity);
    const y0 = row.boxes[0].y;
    return pt.x >= x0 && pt.x <= Math.max(...xs) + CELL && pt.y >= y0 && pt.y <= y0 + CELL;
  }

  private closeMenus(): void {
    document.querySelectorAll<HTMLElement>('.menu').forEach((m) => (m.hidden = true));
  }

  private fileBase(): string {
    const t = (this.p.title ?? '').trim() || 'Kreuzwortraetsel';
    return t.replace(/[^\p{L}\p{N} ._-]+/gu, '').replace(/\s+/g, '-');
  }

  /** Rätsel/Lösung als PNG in die Zwischenablage; geht das nicht, wird das Bild heruntergeladen. */
  private async copyImage(solution: boolean): Promise<void> {
    if (this.entry || this.clueOpen) this.finishEntry();
    const what = solution ? 'Lösung' : 'Rätsel';
    const png = renderPng(this.p, solution);
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('keine Zwischenablage');
      // Promise direkt übergeben, damit der Klick als Nutzeraktion gilt
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      this.flash(`${what} als Bild kopiert – z. B. in Word mit Strg + V einfügen`, 4500);
    } catch {
      try {
        downloadBlob(await png, `${this.fileBase()}${solution ? '-loesung' : ''}.png`);
        this.flash('Zwischenablage hier nicht verfügbar – das Bild wurde stattdessen heruntergeladen', 6000);
      } catch {
        this.flash('Bild konnte nicht erstellt werden');
      }
    }
  }

  private get fillMenu(): HTMLElement {
    return document.getElementById('fill-menu')!;
  }

  private setFill(part: Partial<{ style: BlockStyle; auto: FillMode }>): void {
    const cur = fillOf(this.p);
    const next = { ...cur, ...part };
    if (next.style === cur.style && next.auto === cur.auto) return;
    this.history.record(this.p);
    this.p.fill = next;
    this.changed();
  }

  /** Doppelklick auf ein leeres Feld: Sperrfeld setzen bzw. wieder freigeben. */
  private toggleBlock(pos: Pos): void {
    if (this.p.mode === 'rect' && !inFrame(this.p, pos)) {
      this.flash('Sperrfelder gibt es nur innerhalb des Rahmens');
      return;
    }
    const k = posKey(pos);
    if (!explicitBlocked(this.p).has(k) && autoFilled(this.p).has(k)) {
      this.flash('Dieses Feld wird schon automatisch gefüllt (Menü „Leerfelder“)');
      return;
    }
    this.history.record(this.p);
    const on = toggleBlocked(this.p, pos);
    this.flash(on ? 'Feld gesperrt – wird gefüllt gedruckt. Doppelklick gibt es wieder frei.' : 'Sperrfeld aufgehoben', 3500);
    this.changed();
  }

  private changed(): void {
    pruneBlocked(this.p);
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      savePuzzle(this.p);
      // eigene Fragen für spätere Vorschläge merken
      this.clueSug.remember(
        this.p.words.filter((w) => w.text.trim() && isComplete(this.p, w)).map((w) => [wordLetters(this.p, w).join(''), w.text]),
      );
    }, 250);
    this.render();
  }

  private flash(msg: string, ms = 2500): void {
    this.el.status.textContent = msg;
    this.el.status.classList.add('flash');
    this.flashUntil = performance.now() + ms;
    clearTimeout(this.statusTimer);
    this.statusTimer = window.setTimeout(() => this.showHint(HINT, true), ms);
  }

  /** Hinweise überschreiben eine gerade angezeigte Meldung nicht. */
  private showHint(text = HINT, force = false): void {
    if (!force && performance.now() < this.flashUntil) return;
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
    // Zwischenablage (funktioniert auch zwischen zwei Rätseln/Tabs)
    const inField = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;
    document.addEventListener('copy', (e) => {
      if (inField(e.target) || !this.selIds.size) return;
      const clip = this.copySelection();
      if (clip) {
        e.clipboardData?.setData('text/plain', JSON.stringify(clip));
        e.preventDefault();
      }
    });
    document.addEventListener('cut', (e) => {
      if (inField(e.target) || !this.selIds.size) return;
      const clip = this.copySelection();
      if (clip) {
        e.clipboardData?.setData('text/plain', JSON.stringify(clip));
        e.preventDefault();
        this.deleteSelection('Ausgeschnitten');
      }
    });
    document.addEventListener('paste', (e) => {
      if (inField(e.target)) return;
      clearTimeout(this.pasteTimer);
      try {
        const data = JSON.parse(e.clipboardData?.getData('text/plain') ?? '');
        if (isClip(data)) {
          e.preventDefault();
          this.pasteClip(data);
          return;
        }
      } catch {
        /* kein Rätselinhalt in der Zwischenablage */
      }
      if (this.clip) this.pasteClip(this.clip);
    });
    document.addEventListener('keyup', (e) => {
      if (e.key === ' ' && this.spaceDown) {
        this.spaceDown = false;
        this.el.canvas.classList.remove('panning');
        // kurz angetippt (ohne Verschieben) = Feld überspringen
        if (!this.spacePanned && this.cursor) this.skip(1);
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
        const k = cb.dataset.setting as BoolSetting;
        this.settings[k] = cb.checked;
        saveSettings(this.settings);
        this.render();
      }),
    );
    this.el.fileInput.addEventListener('change', () => this.importFile());
    // Leerfelder-Menü: Darstellung und automatisches Füllen
    this.fillMenu.querySelectorAll<HTMLButtonElement>('[data-fill-style]').forEach((b) =>
      b.addEventListener('click', () => this.setFill({ style: b.dataset.fillStyle as BlockStyle })),
    );
    this.fillMenu.querySelectorAll<HTMLInputElement>('input[name="fill-auto"]').forEach((r) =>
      r.addEventListener('change', () => r.checked && this.setFill({ auto: r.value as FillMode })),
    );
    document.addEventListener('pointerdown', (e) => {
      document.querySelectorAll<HTMLElement>('.menu').forEach((m) => {
        if (!m.hidden && !m.parentElement!.contains(e.target as Node)) m.hidden = true;
      });
    });
  }

  private onPointerDown(e: PointerEvent): void {
    if (this.clueOpen) this.confirmClue(false);
    const svg = this.el.svg;
    if (e.button === 1 || (e.button === 0 && this.spaceDown)) {
      e.preventDefault();
      this.drag = { kind: 'pan', x: e.clientX, y: e.clientY, tx: this.view.tx, ty: this.view.ty };
      if (this.spaceDown) this.spacePanned = true;
      svg.setPointerCapture(e.pointerId);
      this.el.canvas.classList.add('panning');
      return;
    }
    if (e.button !== 0) return;
    const wpt = this.toWorld(e.clientX, e.clientY);

    // Schloss: Rahmen auf-/zusperren
    if (this.p.mode === 'rect' && !this.entry && this.lockHit(wpt)) {
      this.frameUnlocked = !this.frameUnlocked;
      this.flash(
        this.frameUnlocked
          ? 'Rahmen entsperrt: jetzt auch links und oben veränderbar. Klick aufs Schloss sperrt wieder.'
          : 'Rahmen gesperrt: links und oben fix',
        4000,
      );
      this.render();
      return;
    }

    // Rahmen-Anfasser
    if (!this.entry) {
      const edge = this.frameHandleAt(wpt);
      if (edge) {
        this.drag = { kind: 'frame', edge, frame: { top: 0, left: 0, ...this.p.frame } };
        svg.setPointerCapture(e.pointerId);
        return;
      }
    }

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

    // Lösungszeile unter dem Rätsel: ziehen = verschieben, Doppelklick = Standardplatz
    if (!this.entry && this.solBelowHit(wpt)) {
      const s = this.p.solution!;
      const now = performance.now();
      if (this.lastClick?.id === 'solbelow' && now - this.lastClick.t < 450) {
        this.lastClick = null;
        if (s.offset) {
          this.history.record(this.p);
          delete s.offset;
          this.flash('Lösungszeile wieder rechtsbündig unter dem Rätsel');
          this.changed();
        }
        return;
      }
      this.lastClick = { id: 'solbelow', t: now };
      this.drag = { kind: 'solbelow', a: wpt, orig: { ...(s.offset ?? { x: 0, y: 0 }) }, moved: false };
      svg.setPointerCapture(e.pointerId);
      return;
    }

    const cell = this.toCell(e.clientX, e.clientY);
    const half = (wpt.y - cell.r * CELL < CELL / 2 ? 0 : 1) as 0 | 1;

    // Shift/Strg: Auswahlrechteck bzw. (ohne Bewegung) einzelnes Wort an/abwählen
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      if (this.entry) this.finishEntry();
      this.cursor = null;
      this.drag = { kind: 'marquee', a: wpt, b: wpt, start: cell, half, ids: new Set(this.selIds) };
      svg.setPointerCapture(e.pointerId);
      return;
    }

    // Während der Eingabe eines neuen Wortes: Klick in dieses Wort setzt nur den Cursor
    if (this.entry?.isNew && this.entry.phase === 'letters') {
      const w = findWord(this.p, this.entry.wordId);
      if (w && wordCells(w).some((c) => c.r === cell.r && c.c === cell.c)) {
        this.cursor = cell;
        this.render();
        return;
      }
    }
    if (this.entry) this.finishEntry();

    const info = buildIndex(this.p).get(posKey(cell));
    // Lösungswort: Alt + Klick oder Modus „Felder wählen“
    if (info && info.letterWords.length && (e.altKey || this.solActive !== null)) {
      e.preventDefault();
      this.solutionClick(cell);
      return;
    }
    if (info && info.letterWords.length) {
      this.placeCursor(cell);
      return;
    }
    // Lösungsreihe im Rätsel an der Beschriftung verschieben
    const inl = this.p.solution?.display === 'inline' ? this.p.solution.inline : undefined;
    if (inl && inl.r === cell.r && inl.c === cell.c) {
      this.drag = { kind: 'solrow', start: cell, orig: { ...inl }, ok: true, bad: [] };
      svg.setPointerCapture(e.pointerId);
      return;
    }
    // Ziehen am Fragekästchen eines markierten Wortes = verschieben
    if (info && info.clueWords.length) {
      const ws = wordsAtClue(this.p, cell);
      const w = ws.length > 1 ? ws[half] : ws[0];
      if (w && this.selIds.has(w.id)) {
        const words = this.p.words.filter((x) => this.selIds.has(x.id));
        this.drag = {
          kind: 'move',
          start: cell,
          half,
          clickedId: w.id,
          base: without(this.p, this.selIds),
          words,
          letters: collectLetters(this.p, words),
          dr: 0,
          dc: 0,
          result: null,
        };
        svg.setPointerCapture(e.pointerId);
        return;
      }
    }
    const prop = this.proposals.find((x) => x.option && x.option.clue.r === cell.r && x.option.clue.c === cell.c);
    this.drag = {
      kind: 'create',
      run: prop?.run,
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
    this.lastCell = this.toCell(e.clientX, e.clientY);
    if (!d) {
      this.updateHoverCursor(e);
      return;
    }
    if (d.kind === 'marquee') {
      d.b = this.toWorld(e.clientX, e.clientY);
      d.ids = this.wordsInRect(d.a, d.b);
      this.render();
      return;
    }
    if (d.kind === 'solbelow') {
      const w = this.toWorld(e.clientX, e.clientY);
      // waagrecht in ganzen Feldern (bleibt am Raster), senkrecht in Viertelfeldern
      const x = d.orig.x + Math.round((w.x - d.a.x) / CELL) * CELL;
      const y = d.orig.y + Math.round((w.y - d.a.y) / (CELL / 4)) * (CELL / 4);
      const s = this.p.solution!;
      const cur = s.offset ?? { x: 0, y: 0 };
      if (cur.x !== x || cur.y !== y) {
        s.offset = { x, y };
        d.moved = true;
        this.showHint('Loslassen, um die Lösungszeile hier abzulegen · Doppelklick: zurück an den Standardplatz', true);
        this.render();
      }
      return;
    }
    if (d.kind === 'solrow') {
      const cell = this.toCell(e.clientX, e.clientY);
      const pos = { r: d.orig.r + cell.r - d.start.r, c: d.orig.c + cell.c - d.start.c };
      const s = this.p.solution!;
      if (s.inline && s.inline.r === pos.r && s.inline.c === pos.c) return;
      s.inline = pos;
      d.bad = this.solRowConflicts();
      d.ok = !d.bad.length;
      if (!d.ok) {
        this.el.status.textContent = 'Die Lösungsreihe braucht freie Felder';
        this.el.status.classList.add('flash');
      } else this.showHint('Loslassen, um die Lösungsreihe hier abzulegen');
      this.render();
      return;
    }
    if (d.kind === 'move') {
      const cell = this.toCell(e.clientX, e.clientY);
      const dr = cell.r - d.start.r;
      const dc = cell.c - d.start.c;
      if (dr === d.dr && dc === d.dc) return;
      d.dr = dr;
      d.dc = dc;
      d.result = dr || dc ? placeGroup(d.base, d.words, d.letters, dr, dc, { frameUnlocked: this.frameUnlocked }) : null;
      if (d.result && !d.result.ok) {
        this.el.status.textContent = d.result.reason ?? 'Hier nicht möglich';
        this.el.status.classList.add('flash');
      } else this.showHint(d.result ? 'Loslassen, um hier abzulegen' : SELECT_HINT);
      this.render();
      return;
    }
    if (d.kind === 'pan') {
      this.view.tx = d.tx + e.clientX - d.x;
      this.view.ty = d.ty + e.clientY - d.y;
      this.applyTransform();
      if (this.clueOpen) this.positionClueEditor();
      return;
    }
    if (d.kind === 'frame') {
      const wpt = this.toWorld(e.clientX, e.clientY);
      const gx = Math.round(wpt.x / CELL);
      const gy = Math.round(wpt.y / CELL);
      // im Rechteck-Modus nie kleiner als der Inhalt
      const b = this.p.mode === 'rect' ? wordBounds(this.p) : null;
      let top = 0, left = 0, bottom = this.p.frame.rows, right = this.p.frame.cols;
      const e2 = d.edge;
      if (e2 === 'right' || e2 === 'corner') right = clamp(gx, Math.max(left + 3, b ? b.maxC + 1 : -Infinity), left + 80);
      if (e2 === 'bottom' || e2 === 'corner') bottom = clamp(gy, Math.max(top + 3, b ? b.maxR + 1 : -Infinity), top + 80);
      if (e2 === 'left' || e2 === 'topleft') left = clamp(gx, right - 80, Math.min(right - 3, b ? b.minC : Infinity));
      if (e2 === 'top' || e2 === 'topleft') top = clamp(gy, bottom - 80, Math.min(bottom - 3, b ? b.minR : Infinity));
      const f: FrameBox = { top, left, rows: bottom - top, cols: right - left };
      if (f.rows !== d.frame.rows || f.cols !== d.frame.cols || f.top !== d.frame.top || f.left !== d.frame.left) {
        d.frame = f;
        this.showHint(`Rahmen ${f.cols} × ${f.rows}`);
        this.render();
      }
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
        // angrenzende Wörter wachsen mit, statt zu blockieren (z. B. _L → ELF und ER → ERF…)
        d.merge = placeWithMerge(this.p, d.shape, { frameUnlocked: this.frameUnlocked });
        d.result = { ok: d.merge.ok, reason: d.merge.reason, badCells: d.merge.badCells };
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
      d.shape = d.run ? extendRunShape(d.run, cell) : gestureToShape(d, dr, dc);
      if (d.shape) {
        d.merge = placeWithMerge(this.p, d.shape, { frameUnlocked: this.frameUnlocked });
        d.result = { ok: d.merge.ok, reason: d.merge.reason, badCells: d.merge.badCells };
        // Pflicht-Fragekästchen sind nur ein Hinweis – erlaubt, aber unten erwähnt
        const onForced = wordCells(d.shape).some((c) => this.forced.some((f) => f.r === c.r && f.c === c.c));
        if (d.result.ok && onForced) d.result = { ...d.result, reason: 'Hinweis: läuft über ein Feld mit „?“ (dort gehört eigentlich eine Frage hin)' };
      } else {
        d.merge = undefined;
        d.result = { ok: false, reason: 'Vom + aus nach hinten (gerade) oder eine Spalte/Zeile daneben ziehen', badCells: [] };
      }
    }
    const newKey = d.shape ? `${d.shape.start}${d.shape.dir}${d.shape.length}` : d.result ? `x${dr},${dc}` : '';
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
    if (d.kind === 'marquee') {
      const moved = Math.hypot(d.a.x - d.b.x, d.a.y - d.b.y) * this.view.s > 4;
      if (moved) {
        this.selIds = d.ids;
        this.selWordId = [...d.ids][0] ?? null;
      } else {
        // Strg/Shift + Klick: Wort an- oder abwählen
        const ws = wordsAtClue(this.p, d.start);
        const letterWs = buildIndex(this.p).get(posKey(d.start))?.letterWords ?? [];
        const w = ws.length > 1 ? ws[d.half] : ws[0] ?? letterWs[0];
        if (w) {
          if (this.selIds.has(w.id)) this.selIds.delete(w.id);
          else this.selIds.add(w.id);
          this.selWordId = this.selIds.has(w.id) ? w.id : ([...this.selIds][0] ?? null);
        }
      }
      if (this.selIds.size) this.showHint(SELECT_HINT);
      this.render();
      this.panel.reveal(this.selWordId);
      return;
    }
    if (d.kind === 'solbelow') {
      const s = this.p.solution!;
      const target = s.offset;
      s.offset = d.orig.x || d.orig.y ? d.orig : undefined;
      if (d.moved && target && (target.x !== d.orig.x || target.y !== d.orig.y)) {
        this.history.record(this.p);
        if (target.x || target.y) s.offset = target;
        else delete s.offset;
        this.changed();
      } else this.render();
      this.showHint();
      return;
    }
    if (d.kind === 'solrow') {
      const s = this.p.solution!;
      const target = { ...s.inline! };
      s.inline = d.orig;
      if (d.ok && (target.r !== d.orig.r || target.c !== d.orig.c)) {
        this.history.record(this.p);
        s.inline = target;
        this.normalizeRect();
        this.changed();
      } else {
        if (!d.ok) this.flash('Die Lösungsreihe braucht freie Felder – nicht verschoben');
        this.render();
      }
      return;
    }
    if (d.kind === 'move') {
      if (!d.result) {
        // reiner Klick auf ein markiertes Fragekästchen: nur dieses Wort auswählen
        const now = performance.now();
        const isDouble = this.lastClick?.id === d.clickedId && now - this.lastClick.t < 450;
        this.lastClick = { id: d.clickedId, t: now };
        this.select(d.clickedId);
        const w = findWord(this.p, d.clickedId);
        if (isDouble && w) this.openClueEditor(w);
        return;
      }
      if (d.result.ok) {
        this.history.record(this.p);
        const old = this.p;
        this.p = d.result.puzzle;
        this.carrySolution(old, new Set(d.words.map((w) => w.id)), d.dr, d.dc);
        this.normalizeRect();
        this.showHint(SELECT_HINT);
        this.changed();
      } else {
        this.flash(`${d.result.reason ?? 'Hier nicht möglich'} – nicht verschoben`);
        this.render();
      }
      return;
    }
    if (d.kind === 'frame') {
      const f = d.frame;
      if (f.rows !== this.p.frame.rows || f.cols !== this.p.frame.cols || f.top || f.left) {
        this.history.record(this.p);
        // links/oben erweitert oder verkleinert: Inhalt verschieben, damit der Rahmen bei 0,0 beginnt
        this.shiftContent(-f.top, -f.left);
        this.p.frame = { rows: f.rows, cols: f.cols };
        this.changed();
      } else this.render();
      this.showHint();
      return;
    }
    if (d.kind === 'length') {
      const w = findWord(this.p, d.wordId);
      if (w && d.shape && d.result?.ok && d.shape.length !== w.length) {
        this.history.record(this.p);
        if (d.merge?.extended.length) {
          this.p = d.merge.puzzle;
          const names = d.merge.extended.map((x) => `„${wordLetters(this.p, findWord(this.p, x.id)!).map((l) => l || '·').join('')}“`);
          this.flash(`${names.join(', ')} wächst mit – Frage prüfen`, 6000);
        }
        findWord(this.p, d.wordId)!.length = d.shape.length;
        pruneLetters(this.p);
        this.normalizeRect();
        this.autoClue();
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
        // Klick auf ein vorgeschlagenes Fragekästchen (offene Reihe)
        const prop = d.run && this.proposals.find((x) => x.run === d.run);
        // Doppelklick auf ein leeres Feld: Sperrfeld an/aus
        const now = performance.now();
        const id = `cell:${posKey(d.start)}`;
        const isDouble = this.lastClick?.id === id && now - this.lastClick.t < 450;
        this.lastClick = { id, t: now };
        if (isDouble) this.toggleBlock(d.start);
        else if (prop && prop.option) this.createWord(prop.option);
        else this.select(null);
      }
      return;
    }
    if (d.result?.ok) this.createWord(d.shape, d.merge);
    else {
      this.flash(d.result?.reason ?? 'Nicht möglich');
      this.render();
    }
  }

  private showDragStatus(r: PlacementResult): void {
    const m = this.drag?.kind === 'create' || this.drag?.kind === 'length' ? this.drag.merge : undefined;
    const what = this.drag?.kind === 'length' ? 'Länge ändern' : 'Wort anlegen';
    if (r.ok && r.reason) this.showHint(`Loslassen: ${what} · ${r.reason}`, true);
    else if (r.ok && m?.extended.length) this.showHint(`Loslassen: ${what} – das angrenzende Wort wächst mit (gestrichelt)`, true);
    else if (r.ok) this.showHint(`Loslassen: ${what}`, true);
    else {
      this.el.status.textContent = r.reason ?? 'Nicht möglich';
      this.el.status.classList.add('flash');
    }
  }

  private updateHoverCursor(e: PointerEvent): void {
    if (this.spaceDown) return;
    const sel = findWord(this.p, this.selWordId);
    const cv = this.el.canvas;
    if (!this.entry) {
      const wpt = this.toWorld(e.clientX, e.clientY);
      if (this.p.mode === 'rect' && this.lockHit(wpt)) {
        cv.dataset.hover = 'clue';
        this.showHint(this.frameUnlocked ? 'Klick: Rahmen wieder sperren (links/oben fix)' : 'Klick: Rahmen entsperren, um ihn auch links/oben zu verändern');
        this.lockHover = true;
        return;
      }
      if (this.lockHover) {
        this.lockHover = false;
        this.showHint();
      }
      const edge = this.frameHandleAt(wpt);
      if (edge) {
        cv.dataset.hover = edge === 'right' || edge === 'left' ? 'resize-x' : edge === 'bottom' || edge === 'top' ? 'resize-y' : 'resize-xy';
        return;
      }
    }
    if (!this.entry && this.solBelowHit(this.toWorld(e.clientX, e.clientY))) {
      cv.dataset.hover = 'move';
      this.showHint('Ziehen: Lösungszeile verschieben · Doppelklick: zurück rechtsbündig unter das Rätsel');
      this.forcedHover = true;
      return;
    }
    if (sel && !this.entry) {
      const wpt = this.toWorld(e.clientX, e.clientY);
      const h = handlePos(sel);
      if (Math.hypot(wpt.x - h.x, wpt.y - h.y) <= Math.max(9, 12 / this.view.s)) {
        cv.dataset.hover = sel.dir === 'across' ? 'resize-x' : 'resize-y';
        return;
      }
    }
    const info = buildIndex(this.p).get(posKey(this.toCell(e.clientX, e.clientY)));
    const cell = this.toCell(e.clientX, e.clientY);
    const isProp = this.proposals.some((x) => x.option && x.option.clue.r === cell.r && x.option.clue.c === cell.c);
    const onSelClue = !!info?.clueWords.some((w) => this.selIds.has(w.id));
    const fc = this.forced.find((f) => f.r === cell.r && f.c === cell.c);
    if (fc) {
      this.showHint(
        fc.hard
          ? 'Hier gehört eine Frage hin, sonst bekommt eine Buchstabenreihe keine – von hier aus ziehen, um sie anzulegen'
          : 'Hier gehört ein Fragekästchen hin – außer du verlängerst das angrenzende Wort (Anfasser am Wortende); es wächst dann mit',
      );
      this.forcedHover = true;
    } else if (explicitBlocked(this.p).has(posKey(cell))) {
      this.showHint('Sperrfeld · Doppelklick: wieder freigeben · Ziehen: Wort darüber anlegen (hebt die Sperre auf)');
      this.forcedHover = true;
    } else if (this.forcedHover) {
      this.forcedHover = false;
      this.showHint();
    }
    cv.dataset.hover = onSelClue ? 'move' : info?.letterWords.length ? 'letter' : info?.clueWords.length || isProp ? 'clue' : 'empty';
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

  private createWord(shape: WordShape, merge?: MergeResult): void {
    this.history.record(this.p);
    if (merge?.extended.length) {
      // Nachbarwörter wachsen mit (z. B. KO → KO·B)
      this.p = merge.puzzle;
      const names = merge.extended.map((x) => {
        const w = findWord(this.p, x.id)!;
        return `„${wordLetters(this.p, w).map((l) => l || '·').join('')}“`;
      });
      this.flash(`${names.join(', ')} wurde mitverlängert – Frage prüfen`, 6000);
    }
    const w: Word = { id: uid(), clue: shape.clue, start: shape.start, dir: shape.dir, length: shape.length, text: '' };
    this.p.words.push(w);
    this.normalizeRect();
    this.setSingle(w.id);
    this.cursor = null;
    this.entry = { wordId: w.id, isNew: true, phase: 'clue', fixed: fixedIndices(this.p, w) };
    this.changed();
    this.openClueEditor(w);
  }

  /** Genau ein Wort (oder keins) markieren. */
  private setSingle(id: string | null): void {
    this.selWordId = id;
    this.selIds = new Set(id ? [id] : []);
  }

  private select(id: string | null): void {
    this.setSingle(id);
    this.selIds = new Set(id ? [id] : []);
    this.cursor = null;
    if (id) this.showHint(SELECT_HINT);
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
    this.setSingle(w.id);
    this.selIds = new Set([w.id]);
    this.cursor = cell;
    this.render();
    this.panel.reveal(w.id);
  }

  /** Wörter, die vollständig im Rechteck (Weltkoordinaten) liegen. */
  private wordsInRect(a: { x: number; y: number }, b: { x: number; y: number }): Set<string> {
    const r0 = Math.floor(Math.min(a.y, b.y) / CELL);
    const r1 = Math.floor(Math.max(a.y, b.y) / CELL);
    const c0 = Math.floor(Math.min(a.x, b.x) / CELL);
    const c1 = Math.floor(Math.max(a.x, b.x) / CELL);
    const ids = new Set<string>();
    for (const w of this.p.words) {
      if ([w.clue, ...wordCells(w)].every((c) => c.r >= r0 && c.r <= r1 && c.c >= c0 && c.c <= c1)) ids.add(w.id);
    }
    return ids;
  }

  private deleteSelection(msg = 'Gelöscht'): void {
    if (!this.selIds.size) return;
    this.history.record(this.p);
    const n = this.selIds.size;
    this.p = without(this.p, this.selIds);
    this.selIds = new Set();
    this.setSingle(null);
    this.cursor = null;
    this.flash(`${msg}: ${n} ${n === 1 ? 'Wort' : 'Wörter'} (Strg + Z macht es rückgängig)`);
    this.changed();
  }

  private copySelection(): Clip | null {
    const words = this.p.words.filter((w) => this.selIds.has(w.id));
    this.clip = makeClip(this.p, words);
    if (this.clip) this.flash(`${words.length} ${words.length === 1 ? 'Wort' : 'Wörter'} kopiert`);
    return this.clip;
  }

  /** Einfügen nahe der Maus an der ersten passenden Stelle; danach ist das Eingefügte markiert. */
  private pasteClip(clip: Clip): void {
    if (this.entry || this.clueOpen) this.finishEntry();
    const words = clip.words.map((w) => ({ ...w, id: uid() }));
    const anchor = this.lastCell ?? this.viewCenterCell();
    // Kandidaten nach Abstand zur Maus sortiert
    const offs: [number, number][] = [];
    const R = 25;
    for (let dr = -R; dr <= R; dr++) for (let dc = -R; dc <= R; dc++) offs.push([dr, dc]);
    offs.sort((a, b) => a[0] ** 2 + a[1] ** 2 - (b[0] ** 2 + b[1] ** 2));
    for (const [dr, dc] of offs) {
      const res = placeGroup(this.p, words, clip.letters, anchor.r + dr, anchor.c + dc, { frameUnlocked: this.frameUnlocked });
      if (res.ok) {
        this.history.record(this.p);
        this.p = res.puzzle;
        this.normalizeRect();
        this.selIds = new Set(res.ids);
        this.selWordId = res.ids[0] ?? null;
        this.cursor = null;
        this.flash('Eingefügt – zum Verschieben am Fragekästchen ziehen oder Pfeiltasten', 4000);
        this.changed();
        return;
      }
    }
    this.flash('Kein freier Platz in der Nähe gefunden');
  }

  private viewCenterCell(): Pos {
    const r = this.el.svg.getBoundingClientRect();
    return this.toCell(r.left + r.width / 2, r.top + r.height / 2);
  }

  /** Markierte Wörter per Pfeiltaste um ein Feld verschieben. */
  private nudge(dr: number, dc: number): void {
    const words = this.p.words.filter((w) => this.selIds.has(w.id));
    if (!words.length) return;
    const res = placeGroup(without(this.p, this.selIds), words, collectLetters(this.p, words), dr, dc, { frameUnlocked: this.frameUnlocked });
    if (!res.ok) {
      this.flash(`${res.reason ?? 'Hier nicht möglich'} – nicht verschoben`);
      return;
    }
    this.history.record(this.p);
    const old = this.p;
    this.p = res.puzzle;
    this.carrySolution(old, this.selIds, dr, dc);
    this.normalizeRect();
    this.changed();
  }

  // =====================================================================
  // Lösungswort
  // =====================================================================

  /** Lösungsfelder, die nur zu verschobenen Wörtern gehören, wandern mit. */
  private carrySolution(old: Puzzle, ids: Set<string>, dr: number, dc: number): void {
    const s = old.solution;
    if (!s || !this.p.solution) return;
    const stay = new Set<string>();
    const moved = new Set<string>();
    for (const w of old.words) for (const c of wordCells(w)) (ids.has(w.id) ? moved : stay).add(posKey(c));
    this.p.solution.cells = s.cells.map((c) =>
      c && moved.has(posKey(c)) && !stay.has(posKey(c)) ? { r: c.r + dr, c: c.c + dc } : c,
    );
    pruneLetters(this.p);
  }

  private enableSolution(on: boolean): void {
    this.history.record(this.p);
    if (on) this.p.solution ??= { target: '', cells: [], display: 'below', label: 'Lösungswort:', color: null };
    else {
      delete this.p.solution;
      this.solActive = null;
    }
    this.solPanel.showTab('solution');
    this.changed();
  }

  private updateSolution(fn: (s: Solution) => void, record = true): void {
    if (!this.p.solution) return;
    if (record) this.history.record(this.p);
    const before = this.p.solution.display;
    fn(this.p.solution);
    const s = this.p.solution;
    if (s.display === 'inline' && (!s.inline || before !== 'inline')) this.placeInlineRow();
    if (s.display === 'inline' && s.label === 'Lösungswort:' && before !== 'inline') s.label = 'Lösung';
    if (s.display === 'below' && !s.label.trim() && before !== 'below') s.label = 'Lösungswort:';
    this.normalizeRect();
    this.changed();
  }

  /** Zuordnen beginnen/beenden: i = Buchstabe, dem als Nächstes ein Feld gegeben wird. */
  private setSolActive(i: number | null): void {
    const s = this.p.solution;
    if (i !== null && (!s || i >= s.target.length)) i = null;
    if (this.entry || this.clueOpen) this.finishEntry();
    this.solActive = i;
    this.cursor = null;
    if (i !== null) {
      this.solPanel.showTab('solution');
      this.showHint(`Lösungswort Nr. ${i + 1} „${s!.target[i]}“: Klick auf ein blau umkreistes Feld · Klick aufs eigene Feld entfernt es · Esc: fertig`, true);
    } else this.showHint(HINT, true);
    this.render();
  }

  /**
   * Klick auf ein Buchstabenfeld beim Zuordnen (oder Alt + Klick):
   * - aktiver Buchstabe: passendes Feld zuordnen, weiter zum nächsten offenen
   * - ohne aktiven Buchstaben: Feld entfernen bzw. dem ersten offenen gleichen Buchstaben geben
   */
  private solutionClick(cell: Pos): void {
    const s = this.p.solution;
    if (!s || !s.target) {
      if (!s) this.enableSolution(true);
      this.solPanel.showTab('solution');
      this.flash('Zuerst das Lösungswort eingeben – dann bekommt jeder Buchstabe ein Feld');
      return;
    }
    const k = posKey(cell);
    const letter = getLetter(this.p, cell);
    const owner = s.cells.findIndex((c) => c && posKey(c) === k);
    const i = this.solActive;

    if (i === null) {
      if (owner >= 0) {
        this.history.record(this.p);
        s.cells[owner] = null;
        this.flash(`Feld von Nr. ${owner + 1} „${s.target[owner]}“ entfernt`);
        this.changed();
        return;
      }
      const j = [...s.target].findIndex((ch, x) => ch === letter && !s.cells[x]);
      if (j < 0) {
        this.flash(
          !letter
            ? 'Das Feld ist noch leer – Buchstabe zuerst eintragen'
            : s.target.includes(letter)
              ? `Alle „${letter}“ des Lösungsworts haben schon ein Feld`
              : `„${letter}“ kommt im Lösungswort nicht vor`,
        );
        return;
      }
      this.history.record(this.p);
      s.cells[j] = cell;
      this.flash(`Feld für Nr. ${j + 1} „${letter}“`);
      this.changed();
      return;
    }

    // aktiver Buchstabe
    const want = s.target[i];
    if (owner === i) {
      this.history.record(this.p);
      s.cells[i] = null;
      this.flash(`Feld von Nr. ${i + 1} entfernt – anderes Feld wählen`);
      this.changed();
      return;
    }
    if (letter && letter !== want) {
      this.flash(`Hier steht „${letter}“ – gesucht ist „${want}“ (Nr. ${i + 1})`);
      return;
    }
    this.history.record(this.p);
    if (owner >= 0) s.cells[owner] = null; // Feld wechselt den Besitzer
    s.cells[i] = cell;
    const st = solutionStatus(this.p);
    const next = st.find((x) => x.index > i && x.state !== 'ok') ?? st.find((x) => x.state !== 'ok');
    if (owner >= 0) this.flash(`Feld gehörte bisher zu Nr. ${owner + 1} – die ist jetzt wieder offen`, 4000);
    else if (!next) this.flash('✓ Jeder Buchstabe des Lösungsworts hat ein Feld', 4000);
    this.changed();
    this.setSolActive(next ? next.index : null);
  }

  private autoAssignSolution(): void {
    const s = this.p.solution;
    if (!s) return;
    this.history.record(this.p);
    const n = autoAssign(s, this.p);
    const rest = solutionStatus(this.p).filter((x) => x.state !== 'ok').length;
    this.solActive = null;
    this.flash(n ? `${n} Buchstaben zugeordnet${rest ? ` – ${rest} noch ohne passendes Feld` : ' ✓'}` : 'Kein passendes freies Feld gefunden');
    this.changed();
  }

  /** Felder der Lösungsreihe, die nicht frei sind. */
  private solRowConflicts(): Pos[] {
    const idx = buildIndex(this.p);
    return solutionRowCells(this.p).filter((c) => {
      const info = idx.get(posKey(c));
      const blocked = !!info && (info.clueWords.length > 0 || info.letterWords.length > 0);
      const outside = this.p.mode === 'rect' && !this.frameUnlocked && (c.r < 0 || c.c < 0);
      return blocked || outside;
    });
  }

  /** Lösungsreihe im Rätsel: erste freie Stelle von unten suchen, sonst unter den Rahmen. */
  private placeInlineRow(): void {
    const s = this.p.solution!;
    const n = Math.max(1, solutionLength(s));
    const idx = buildIndex(this.p);
    const free = (r: number, c: number) => {
      const info = idx.get(`${r},${c}`);
      return !info || (!info.clueWords.length && !info.letterWords.length);
    };
    for (let r = this.p.frame.rows - 1; r >= 0; r--) {
      for (let c = 0; c + n < this.p.frame.cols; c++) {
        let ok = true;
        for (let i = 0; i <= n && ok; i++) ok = free(r, c + i);
        if (ok) {
          s.inline = { r, c };
          return;
        }
      }
    }
    s.inline = { r: this.p.frame.rows, c: 0 };
  }

  private ensureVisibleCell(pos: Pos): void {
    const r = this.el.svg.getBoundingClientRect();
    const size = CELL * this.view.s;
    const x = pos.c * size + this.view.tx;
    const y = pos.r * size + this.view.ty;
    if (x >= 16 && y >= 16 && x + size <= r.width - 16 && y + size <= r.height - 16) return;
    this.view.tx += r.width / 2 - (x + size / 2);
    this.view.ty += r.height / 2 - (y + size / 2);
    this.applyTransform();
  }

  private deleteWord(id: string): void {
    this.history.record(this.p);
    removeWord(this.p, id);
    this.setSingle(null);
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
    this.updateClueHint(w);
    this.updateClueSugs(w);
    this.positionClueEditor();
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

  /** Fragevorschläge unter dem Frage-Feld (sobald das Wort vollständig ist). */
  private updateClueSugs(w: Word): void {
    const box = this.el.clueEditor.querySelector<HTMLElement>('#clue-sugs')!;
    if (!isComplete(this.p, w)) {
      box.innerHTML = '<span class="clue-sugs-note">Fragevorschläge erscheinen, sobald das Wort eingetragen ist</span>';
      return;
    }
    const answer = wordLetters(this.p, w).join('');
    this.suggest.ensureLoaded();
    const cat = this.suggest.dict?.lookup(answer)?.category;
    const list = this.clueSug.get(answer, cat, this.el.clueInput.value).slice(0, 12);
    if (!list.length) {
      box.innerHTML = this.clueSug.ready ? '<span class="clue-sugs-note">Keine Vorschläge für dieses Wort</span>' : '<span class="clue-sugs-note">Vorschläge werden geladen …</span>';
      return;
    }
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    box.innerHTML = list
      .map((s) => `<button tabindex="-1" class="sug-${s.kind}" data-text="${esc(s.text)}" title="${s.kind === 'own' ? 'früher von dir verwendet' : s.kind === 'cat' ? 'Kategorie' : 'Synonym (OpenThesaurus)'}">${s.kind === 'own' ? '★ ' : ''}${esc(s.text)}</button>`)
      .join('');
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
      this.showHint(LETTER_HINT);
    } else {
      this.cursor = cells[0];
    }
    this.setSingle(w.id);
    this.render();
  }

  private finishEntry(): void {
    if (this.clueOpen) this.closeClueEditor();
    const wasNew = !!this.entry?.isNew;
    const w = findWord(this.p, this.entry?.wordId);
    this.entry = null;
    this.cursor = null;
    this.showHint();
    if (wasNew && this.autoClue()) this.changed();
    else this.render();
    // Frage noch leer, Wort fertig → gleich zur Frage, jetzt mit Vorschlägen
    if (wasNew && w && !w.text.trim() && isComplete(this.p, w)) {
      this.setSingle(w.id);
      this.openClueEditor(w);
    }
  }

  /**
   * Hilfe „Fragekästchen automatisch“: offene Reihen mit genau einem möglichen
   * Platz bekommen ihr Fragekästchen. Gibt die Anzahl gesetzter Kästchen zurück.
   */
  private autoClue(): number {
    if (this.p.mode !== 'rect' || !this.settings.autoClue) return 0;
    let n = 0;
    for (let guard = 0; guard < 50; guard++) {
      // nur geschlossene Reihen – offene könnten noch wachsen (z. B. BANANA durch NA)
      const run = openRuns(this.p).find((r) => isClosed(this.p, r) && clueOptions(this.p, r).length === 1);
      if (!run) break;
      const o = clueOptions(this.p, run)[0];
      this.p.words.push({ id: uid(), clue: o.clue, start: o.start, dir: o.dir, length: o.length, text: '' });
      growFrame(this.p);
      n++;
    }
    if (n) this.flash(`${n} ${n === 1 ? 'Fragekästchen' : 'Fragekästchen'} automatisch gesetzt – Frage fehlt noch`);
    return n;
  }

  /** Feld überspringen (Leertaste/Tab) bzw. zurück (Shift+Tab). */
  private skip(step: 1 | -1): void {
    const w = findWord(this.p, this.selWordId);
    if (!w || !this.cursor) return;
    const cells = wordCells(w);
    const i = cells.findIndex((c) => posKey(c) === posKey(this.cursor!));
    const j = this.nextIndex(w, i, step);
    if (j !== null) {
      this.cursor = cells[j];
      this.render();
    }
  }

  /** Esc während des Anlegens: neues Wort komplett verwerfen. */
  private discardNew(): void {
    this.closeClueEditor();
    const prev = this.history.drop();
    if (prev) this.p = prev;
    this.entry = null;
    this.cursor = null;
    this.setSingle(null);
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
      // Beim Anlegen: weiter zum nächsten noch leeren Feld (Lücken füllen überschreibt nichts)
      const j = this.entry?.isNew ? this.nextEmptyIndex(w, i) : this.nextIndex(w, i, +1);
      if (j === null) {
        if (this.entry?.isNew) {
          // fertig erst, wenn alles voll ist – sonst zum ersten leeren Feld
          const empty = cells.findIndex((c, k) => !this.entry!.fixed.has(k) && !getLetter(this.p, c));
          if (empty < 0) {
            this.finishEntry();
            this.changed();
            return;
          }
          this.cursor = cells[empty];
          continue;
        }
        break; // am Wortende stehen bleiben
      }
      this.cursor = cells[j];
    }
    this.changed();
  }

  /** Nächstes leeres, nicht fixes Feld nach i (beim Anlegen). */
  private nextEmptyIndex(w: Word, i: number): number | null {
    const cells = wordCells(w);
    const fixed = this.entry?.fixed ?? new Set<number>();
    for (let j = i + 1; j < w.length; j++) if (!fixed.has(j) && !getLetter(this.p, cells[j])) return j;
    return null;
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
    if (this.entry?.isNew && cur && ws.some((x) => x.id === cur.id)) {
      // innerhalb des neuen Wortes bewegen, ohne die Eingabe zu beenden
      this.cursor = n;
      this.render();
      return;
    }
    const w = ws.find((x) => x.dir === axis) ?? ws.find((x) => cur && x.id === cur.id) ?? ws[0];
    if (this.entry) this.finishEntry();
    this.setSingle(w.id);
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
      if (k === 'a') {
        e.preventDefault();
        if (this.entry || this.clueOpen) this.finishEntry();
        this.selIds = new Set(this.p.words.map((w) => w.id));
        this.selWordId = this.p.words[0]?.id ?? null;
        this.cursor = null;
        this.showHint(SELECT_HINT);
        this.render();
        return;
      }
      if (k === 'c' || k === 'x') {
        // eigentliches Kopieren im copy/cut-Ereignis; Notlösung, falls es ausbleibt
        if (this.selIds.size) this.copySelection();
        return;
      }
      if (k === 'v') {
        clearTimeout(this.pasteTimer);
        this.pasteTimer = window.setTimeout(() => this.clip && this.pasteClip(this.clip), 80);
        return;
      }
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
        this.spacePanned = false;
        this.el.canvas.classList.add('panning');
      }
      return;
    }
    if (e.key === 'Escape' && this.solActive !== null) {
      this.setSolActive(null);
      return;
    }
    if (e.key === 'Escape') {
      if (this.entry?.isNew) this.discardNew();
      else {
        this.select(null);
        this.showHint();
      }
      return;
    }

    if (this.cursor) {
      if (e.key === 'Backspace') { e.preventDefault(); this.backspace(); return; }
      if (e.key === 'Tab') { e.preventDefault(); this.skip(e.shiftKey ? -1 : 1); return; }
      if (/^[1-9]$/.test(e.key)) {
        const item = this.suggest.itemForKey(+e.key);
        if (item) { e.preventDefault(); this.pickSuggestion(item); }
        return;
      }
      if (e.key === '?') { e.preventDefault(); this.skip(1); return; }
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

    if (this.selIds.size) {
      const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      if (arrows[e.key]) { e.preventDefault(); this.nudge(...arrows[e.key]); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.deleteSelection(); return; }
    }
    const sel = findWord(this.p, this.selWordId);
    if (sel) {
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
        this.deleteSelection();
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
      case 'mode-free':
      case 'mode-rect':
        this.setMode(a === 'mode-free' ? 'free' : 'rect');
        break;
      case 'helpers':
        this.el.helpersMenu.hidden = !this.el.helpersMenu.hidden;
        this.fillMenu.hidden = true;
        break;
      case 'fillmenu':
        this.fillMenu.hidden = !this.fillMenu.hidden;
        this.el.helpersMenu.hidden = true;
        break;
      case 'imgmenu': {
        const m = document.getElementById('img-menu')!;
        m.hidden = !m.hidden;
        break;
      }
      case 'copy-puzzle':
      case 'copy-solution':
        this.closeMenus();
        void this.copyImage(a === 'copy-solution');
        break;
      case 'svg-puzzle':
      case 'svg-solution': {
        this.closeMenus();
        if (this.entry || this.clueOpen) this.finishEntry();
        const sol = a === 'svg-solution';
        const { svg } = buildSvg(this.p, sol);
        downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `${this.fileBase()}${sol ? '-loesung' : ''}.svg`);
        break;
      }
      case 'frame':
        this.openSizeDialog('frame');
        break;
      case 'pdf':
        this.openPdfDialog();
        break;
      case 'generator':
        this.openGenerator();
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

  private setMode(mode: Mode): void {
    if (this.p.mode === mode) return;
    if (this.entry || this.clueOpen) this.finishEntry();
    this.history.record(this.p);
    this.p.mode = mode;
    if (mode === 'rect') {
      // Rechteck: nichts darf links/oberhalb liegen → bei Bedarf alles verschieben
      this.frameUnlocked = false;
      this.normalizeRect();
      this.flash('Rechteck-Rätsel: Rahmen links und oben fix, nach rechts und unten erweiterbar');
    } else {
      this.flash('Freies Rätsel: Der Rahmen dient nur zur Orientierung');
    }
    this.changed();
  }

  /** Welcher Rahmen-Anfasser liegt unter dem Mauszeiger? */
  private lockHit(wpt: { x: number; y: number }): boolean {
    return Math.hypot(wpt.x - LOCK_POS.x, wpt.y - LOCK_POS.y) <= Math.max(11, 14 / this.view.s);
  }

  /** Inhalt verschieben und die Ansicht mitziehen, damit optisch nichts springt. */
  private shiftContent(dr: number, dc: number): void {
    if (!dr && !dc) return;
    translate(this.p, dr, dc);
    this.view.tx -= dc * CELL * this.view.s;
    this.view.ty -= dr * CELL * this.view.s;
    if (this.cursor) this.cursor = { r: this.cursor.r + dr, c: this.cursor.c + dc };
  }

  /** Rechteck-Modus nach einer Änderung: nichts links/oberhalb, Rahmen umfasst alles. */
  private normalizeRect(): void {
    if (this.p.mode !== 'rect') return;
    const b = wordBounds(this.p);
    if (b) {
      // ragt etwas links/oben hinaus (nur entsperrt möglich): Rahmen dort erweitern
      const dr = Math.max(0, -b.minR);
      const dc = Math.max(0, -b.minC);
      this.shiftContent(dr, dc);
      this.p.frame = { rows: this.p.frame.rows + dr, cols: this.p.frame.cols + dc };
    }
    growFrame(this.p);
  }

  private frameHandleAt(wpt: { x: number; y: number }): FrameEdge | null {
    const hit = Math.max(9, 13 / this.view.s);
    const unlocked = this.p.mode === 'rect' && this.frameUnlocked;
    for (const h of frameHandles({ top: 0, left: 0, ...this.p.frame }, unlocked)) {
      if (Math.abs(wpt.x - h.x) <= hit && Math.abs(wpt.y - h.y) <= hit) return h.edge;
    }
    return null;
  }

  private applySettings(): void {
    document.querySelectorAll<HTMLInputElement>('[data-setting]').forEach((cb) => {
      cb.checked = this.settings[cb.dataset.setting as BoolSetting];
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
    const modePick = d.querySelector<HTMLElement>('.mode-pick')!;
    modePick.hidden = mode !== 'new';
    d.querySelector<HTMLInputElement>(`input[name="kind"][value="${mode === 'new' ? DEFAULT_MODE : this.p.mode}"]`)!.checked = true;
    d.querySelector('#size-note')!.textContent =
      mode === 'new'
        ? 'Das aktuelle Rätsel wird ersetzt. Rückgängig ist möglich, sicherer ist vorher „Speichern“.'
        : this.p.mode === 'rect'
          ? 'Der Rahmen wächst nach rechts und unten. Kleiner als der Inhalt geht nicht.'
          : 'Der Rahmen dient nur zur Orientierung.';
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
        const kind = (d.querySelector<HTMLInputElement>('input[name="kind"]:checked')?.value ?? 'rect') as Mode;
        const fill = this.p.fill;
        this.p = newPuzzle(r, c, kind);
        if (fill) this.p.fill = { ...fill }; // Leerfelder-Einstellung bleibt
        this.setSingle(null);
        this.cursor = null;
      } else {
        this.p.frame = { rows: r, cols: c };
        if (this.p.mode === 'rect') growFrame(this.p);
      }
      this.changed();
      this.fitView();
    };
    d.showModal();
    cols.select();
  }

  /** Generator: Liste „Antwort = Frage“ → freies Rätsel. Die Liste bleibt gespeichert (Neu würfeln). */
  private openGenerator(): void {
    if (this.entry || this.clueOpen) this.finishEntry();
    const d = document.querySelector<HTMLDialogElement>('#gen-dialog')!;
    const ta = d.querySelector<HTMLTextAreaElement>('#gen-text')!;
    const prev = d.querySelector<HTMLElement>('#gen-preview')!;
    const info = d.querySelector<HTMLElement>('#gen-info')!;
    const ok = d.querySelector<HTMLButtonElement>('#gen-ok')!;
    const orderEls = d.querySelectorAll<HTMLInputElement>('input[name="gen-order"]');
    try {
      const saved = JSON.parse(localStorage.getItem('kwr.generator.v1') ?? '{}');
      if (saved.text && !ta.value) ta.value = saved.text;
      if (saved.order) orderEls.forEach((r) => (r.checked = r.value === saved.order));
    } catch {
      /* egal */
    }
    const answerFirst = () => d.querySelector<HTMLInputElement>('input[name="gen-order"]:checked')!.value === 'answer';
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const update = () => {
      const { items, errors } = parseList(ta.value, answerFirst());
      prev.innerHTML =
        items.map((it) => `<div><b>${esc(normalizeInput(it.answer))}</b><span>${esc(it.clue)}</span></div>`).join('') +
        errors.map((n) => `<div class="err">Zeile ${n}: nicht erkannt (Antwort = Frage)</div>`).join('');
      info.textContent = items.length
        ? `${items.length} ${items.length === 1 ? 'Wort' : 'Wörter'} – das aktuelle Rätsel wird ersetzt (Rückgängig möglich). Nochmal erzeugen ergibt eine andere Anordnung.`
        : '';
      ok.disabled = items.length < 2;
      ok.textContent = this.genUsed ? 'Neu erzeugen' : 'Rätsel erzeugen';
    };
    ta.oninput = update;
    orderEls.forEach((r) => (r.onchange = update));
    update();
    d.returnValue = '';
    d.onclose = () => {
      try {
        localStorage.setItem('kwr.generator.v1', JSON.stringify({ text: ta.value, order: answerFirst() ? 'answer' : 'clue' }));
      } catch {
        /* egal */
      }
      if (d.returnValue !== 'ok') return;
      const { items } = parseList(ta.value, answerFirst());
      this.flash('Rätsel wird erzeugt …');
      // kurz warten, damit die Meldung sichtbar wird
      setTimeout(() => {
        const res = generate(items, 1500);
        if (!res) return;
        this.history.record(this.p);
        if (this.p.fill) res.puzzle.fill = { ...this.p.fill };
        this.p = res.puzzle;
        this.setSingle(null);
        this.cursor = null;
        this.genUsed = true;
        this.changed();
        this.fitView();
        const loose = res.loose.length ? ` · nicht verbunden: ${res.loose.join(', ')}` : '';
        this.flash(`${res.connected} von ${items.length} Wörtern verbunden, ${res.crossings} Kreuzungen${loose} – „Generator“ → „Neu erzeugen“ für eine andere Anordnung`, 9000);
      }, 30);
    };
    d.showModal();
    ta.focus();
  }

  private openPdfDialog(): void {
    if (this.entry || this.clueOpen) this.finishEntry();
    const d = document.querySelector<HTMLDialogElement>('#pdf-dialog')!;
    const title = d.querySelector<HTMLInputElement>('#pdf-title')!;
    const cell = d.querySelector<HTMLInputElement>('#pdf-cell')!;
    const puz = d.querySelector<HTMLInputElement>('#pdf-puzzle')!;
    const sol = d.querySelector<HTMLInputElement>('#pdf-solution')!;
    const info = d.querySelector<HTMLElement>('#pdf-info')!;
    const ok = d.querySelector<HTMLButtonElement>('#pdf-ok')!;
    const a = printArea(this.p);
    title.value = this.p.title ?? '';
    cell.value = String(autoCellMm(this.p, !!title.value.trim()));
    const update = () => {
      const fit = maxFitMm(this.p, !!title.value.trim());
      cell.max = String(fit);
      const mm = +cell.value || autoCellMm(this.p, !!title.value.trim());
      const open = this.p.words.filter((w) => wordIssues(this.p, w).length).length;
      const parts = [
        `${a.cols} × ${a.rows} Felder → ${Math.round(a.cols * mm)} × ${Math.round(a.rows * mm)} mm auf A4`,
        mm > fit + 0.01 ? '<span class="warn">Zu groß für eine A4-Seite – höchstens ' + fit + ' mm</span>' : '',
        mm < 6 ? '<span class="warn">Sehr klein – Fragen werden schwer lesbar</span>' : '',
        open ? `<span class="warn">${open} ${open === 1 ? 'Wort hat' : 'Wörter haben'} noch Hinweise (Prüfung)</span>` : '',
      ].filter(Boolean);
      info.innerHTML = parts.join('<br>');
      ok.disabled = (!puz.checked && !sol.checked) || mm > fit + 0.01 || mm < 4;
    };
    [title, cell, puz, sol].forEach((el) => (el.oninput = update));
    update();
    d.returnValue = '';
    d.onclose = () => {
      if (d.returnValue !== 'ok') return;
      const t = title.value.trim();
      if (t !== (this.p.title ?? '')) {
        this.p.title = t || undefined;
        this.changed();
      }
      const bytes = buildPdf(this.p, { title: t, puzzlePage: puz.checked, solutionPage: sol.checked, cellMm: +cell.value || 0 });
      const name = (t || 'kreuzwortraetsel').replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'kreuzwortraetsel';
      downloadPdf(bytes, name);
      this.flash('PDF erstellt');
    };
    d.showModal();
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
      this.setSingle(null);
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
    this.setSingle(id);
    this.cursor = wordCells(w)[0];
    this.ensureVisible(w);
    this.render();
    this.el.canvas.focus({ preventScroll: true });
  };
  beginClueEdit = (id: string) => {
    this.history.record(this.p);
    if (this.selWordId !== id) {
      this.setSingle(id);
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
