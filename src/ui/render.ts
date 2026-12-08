/**
 * Zeichnet das Rätsel als SVG (als String, wird in <g id="world"> gesetzt).
 * Farben/Größen für Einzel-Tweaks stehen oben gesammelt.
 */
import {
  buildIndex,
  contentBounds,
  wordBounds,
  getLetter,
  isStraight,
  key,
  posKey,
  startPos,
  wordCells,
  wordsAtClue,
  type Pos,
  type Puzzle,
  type Word,
  type WordShape,
} from '../core/model';
import { plainText } from '../core/textfit';
import type { Run } from '../core/analysis';
import { darkEdges, filledCells, fillOf, puzzleArea } from '../core/fill';
import type { Conflict } from '../core/group';
import { CELL, CLUE_FONT, CLUE_WEIGHT, LETTER_FONT, SOL, clueTextBox, fitClue, solNumBox, solutionRowLayout, wordIssues, type SolRow } from './layout';

// ---- Farben (bewusst kein Rot) ----
const COLOR = {
  ink: '#16181d',
  gridLine: '#d5d9e0',
  frame: '#3a3f4b',
  letter: '#16181d',
  clueBg: '#16181d',
  clueText: '#ffffff',
  accent: '#2f6bff',
  accentSoft: 'rgba(47,107,255,0.10)',
  accentCursor: 'rgba(47,107,255,0.26)',
  fixed: 'rgba(22,24,29,0.07)',
  warn: '#e0a100',
  warnSoft: 'rgba(224,161,0,0.18)',
  blockBlack: '#16181d', // Sperrfeld schwarz
  blockGray: '#c7cbd2', // Sperrfeld grau
  hatch: '#16181d', // Schraffur-Linien
};
/** Breite der weißen Trennlinie zwischen benachbarten Fragekästchen */
export const DARK_GAP = 1.4;
/** Schraffur: Linienabstand (Feld = 40 → 5 Linien pro Feld, wie im PDF) */
const HATCH_STEP = 8;

/** Buchstaben im Feld: Größe und Grundlinie. Großbuchstaben sind ca. 0,72 × Schriftgröße hoch,
 *  daher Grundlinie um die halbe Versalhöhe unter die Feldmitte – unabhängig von der Schriftart. */
const LETTER_SIZE = 22;
const LETTER_BASELINE = LETTER_SIZE * 0.36;

/** Leerer Rand (in Feldern) um Rahmen und Inhalt, auf dem man weiterzeichnen kann. */
export const PAD = 6;

export interface Preview {
  shape: WordShape;
  ok: boolean;
  badCells: Pos[];
  /** Felder, um die ein Nachbarwort mitwächst */
  extraCells?: Pos[];
}

export interface FrameBox {
  top: number;
  left: number;
  rows: number;
  cols: number;
}

export type FrameEdge = 'right' | 'bottom' | 'corner' | 'left' | 'top' | 'topleft';

/** Position des Schlosses (Weltkoordinaten, links oberhalb der Rahmenecke). */
export const LOCK_POS = { x: -15, y: -15 };

/** Offene Reihe mit vorgeschlagenem Fragekästchen (oder null, wenn keins passt) */
export interface Proposal {
  run: Run;
  option: WordShape | null;
}

export interface RenderInput {
  p: Puzzle;
  /** Hauptauswahl (Längen-Anfasser, Fragenliste) */
  selWordId: string | null;
  /** alle markierten Wörter */
  selIds: Set<string>;
  /** Verschieben/Einfügen: Felder mit Problemen und Buchstabenkonflikte */
  moveBad: Pos[];
  conflicts: Conflict[];
  /** Vorschau eines Wortvorschlags (graue Buchstaben in leeren Feldern) */
  ghost: { pos: Pos; ch: string }[];
  /** Auswahlrechteck in Weltkoordinaten */
  marquee: { x: number; y: number; w: number; h: number } | null;
  cursor: Pos | null;
  /** Felder, die beim Eintippen übersprungen werden (fix durch Kreuzung) */
  fixedKeys: Set<string>;
  preview: Preview | null;
  validate: boolean;
  showHandle: boolean;
  /** Lösungswort: Felder, die zum nächsten gesuchten Buchstaben passen */
  solCandidates: Pos[];
  /** Lösungswort: bisheriges Feld des Buchstabens, der gerade zugeordnet wird */
  solActiveCell: Pos | null;
  /** Lösungsreihe: belegte Felder beim Verschieben */
  moveBadExtra: Pos[];
  /** Pflicht-Fragekästchen (Rechteck-Hilfe) */
  forced: (Pos & { hard: boolean })[];
  /** Rechteck-Hilfe Fortschritt: leere Felder im Rahmen */
  holes: Pos[] | null;
  proposals: Proposal[];
  /** neuer Rahmen während des Ziehens (top/left < 0 = nach links/oben erweitert) */
  framePreview: FrameBox | null;
  /** Rechteck-Modus: Schloss offen → Rahmen auch links/oben veränderbar */
  frameUnlocked: boolean;
  /** linke/obere Rahmenkante aufleuchten lassen (Versuch, dort hinauszuziehen) */
  frameFlash: boolean;
  showFrameHandles: boolean;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rect = (r: number, c: number, attrs: string) =>
  `<rect x="${c * CELL}" y="${r * CELL}" width="${CELL}" height="${CELL}" ${attrs}/>`;

export function renderWorld(inp: RenderInput): string {
  const { p } = inp;
  const out: string[] = [];
  const idx = buildIndex(p);
  const b = contentBounds(p);
  const sel = p.words.find((w) => w.id === inp.selWordId);

  // 1) Hintergrund-Raster (Zeichenfläche)
  const gx = (b.minC - PAD) * CELL;
  const gy = (b.minR - PAD) * CELL;
  const gw = (b.maxC - b.minC + 1 + 2 * PAD) * CELL;
  const gh = (b.maxR - b.minR + 1 + 2 * PAD) * CELL;
  // Fläche innerhalb des Rahmens weiß, darüber das Raster
  out.push(`<rect x="0" y="0" width="${p.frame.cols * CELL}" height="${p.frame.rows * CELL}" fill="#ffffff"/>`);
  out.push(`<rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" fill="url(#grid)" />`);

  // Löcher im Rahmen (Rechteck-Hilfe)
  if (inp.holes) for (const h of inp.holes) out.push(rect(h.r, h.c, `fill="url(#holes)"`));

  // Sperrfelder (einzeln gesetzt oder automatisch gefüllt)
  const blockFill = { hatch: 'url(#blockHatch)', black: COLOR.blockBlack, gray: COLOR.blockGray }[fillOf(p).style];
  for (const f of filledCells(p)) out.push(rect(f.r, f.c, `fill="${blockFill}" stroke="${COLOR.ink}" stroke-width="1" class="blocked"`));

  // Pflicht-Fragekästchen: hier muss eine Frage hin
  for (const f of inp.forced) {
    const x = f.c * CELL;
    const y = f.r * CELL;
    out.push(
      `<rect x="${x + 1}" y="${y + 1}" width="${CELL - 2}" height="${CELL - 2}" fill="url(#${f.hard ? 'forced' : 'forcedSoft'})" stroke="#16181d" stroke-width="1"/>` +
        `<text x="${x + CELL / 2}" y="${y + CELL / 2 + 5.5}" font-family="${esc(LETTER_FONT)}" font-size="15" font-weight="700" text-anchor="middle" fill="#ffffff" opacity="0.9">?</text>`,
    );
  }

  // 2) Buchstabenfelder
  for (const [k, info] of idx) {
    if (info.letterWords.length === 0) continue;
    const [r, c] = k.split(',').map(Number);
    out.push(rect(r, c, `fill="#fff" stroke="${COLOR.ink}" stroke-width="1"`));
  }

  // Lösungsfelder einfärben
  const sol = p.solution;
  if (sol?.color) for (const c of sol.cells) if (c) out.push(rect(c.r, c.c, `fill="${sol.color}" stroke="${COLOR.ink}" stroke-width="1"`));

  // 3) Markierungen: fixe Felder, gewähltes Wort, Cursor
  for (const k of inp.fixedKeys) {
    const [r, c] = k.split(',').map(Number);
    out.push(rect(r, c, `fill="${COLOR.fixed}"`));
  }
  for (const w of p.words) {
    if (!inp.selIds.has(w.id)) continue;
    for (const c of wordCells(w)) out.push(rect(c.r, c.c, `fill="${COLOR.accentSoft}"`));
  }
  if (inp.cursor) out.push(rect(inp.cursor.r, inp.cursor.c, `fill="${COLOR.accentCursor}"`));

  // 4) Buchstaben
  for (const [k, info] of idx) {
    if (info.letterWords.length === 0) continue;
    const ch = p.letters[k];
    if (!ch) continue;
    const [r, c] = k.split(',').map(Number);
    out.push(
      `<text x="${c * CELL + CELL / 2}" y="${r * CELL + CELL / 2 + LETTER_BASELINE}" class="letter" font-family="${esc(LETTER_FONT)}" font-size="${LETTER_SIZE}" font-weight="600" text-anchor="middle" fill="${COLOR.letter}">${esc(ch)}</text>`,
    );
  }

  // Lösungsfelder: Kreis mit Lücke rechts unten, Nummer in der Lücke
  if (sol) sol.cells.forEach((c, i) => c && out.push(solutionMark(c.c * CELL, c.r * CELL, i + 1, sol.color ?? '#ffffff')));
  if (inp.solActiveCell) {
    const c = inp.solActiveCell;
    out.push(`<rect x="${c.c * CELL + 1.5}" y="${c.r * CELL + 1.5}" width="${CELL - 3}" height="${CELL - 3}" fill="none" stroke="${COLOR.accent}" stroke-width="2.5" rx="2"/>`);
  }
  for (const c of inp.solCandidates) {
    out.push(`<circle cx="${c.c * CELL + SOL.cx}" cy="${c.r * CELL + SOL.cy}" r="${SOL.r}" fill="none" stroke="${COLOR.accent}" stroke-width="2" stroke-dasharray="4 3"/>`);
  }
  out.push(renderSolutionRow(p));

  for (const g of inp.ghost) {
    out.push(
      `<text x="${g.pos.c * CELL + CELL / 2}" y="${g.pos.r * CELL + CELL / 2 + LETTER_BASELINE}" font-family="${esc(LETTER_FONT)}" font-size="${LETTER_SIZE}" font-weight="600" text-anchor="middle" fill="#9aa3b2">${esc(g.ch)}</text>`,
    );
  }

  // 5) Fragekästchen
  const seenClue = new Set<string>();
  for (const w of p.words) {
    const ck = posKey(w.clue);
    if (seenClue.has(ck)) continue;
    seenClue.add(ck);
    out.push(renderClueCell(p, w.clue, inp));
  }

  // Weiße Trennlinien zwischen benachbarten dunklen Feldern
  for (const e of darkEdges(p)) {
    const x = (e.c + 1) * CELL;
    const y = (e.r + 1) * CELL;
    out.push(
      e.side === 'right'
        ? `<line x1="${x}" y1="${e.r * CELL}" x2="${x}" y2="${y}" stroke="#fff" stroke-width="${DARK_GAP}"/>`
        : `<line x1="${e.c * CELL}" y1="${y}" x2="${x}" y2="${y}" stroke="#fff" stroke-width="${DARK_GAP}"/>`,
    );
  }

  // 6) Pfeile
  for (const w of p.words) {
    const ws = wordsAtClue(p, w.clue);
    out.push(renderArrow(w, ws.length > 1 ? ws.findIndex((x) => x.id === w.id) : -1));
  }

  // 7) Cursor-Rahmen
  if (inp.cursor) {
    const { r, c } = inp.cursor;
    out.push(
      `<rect x="${c * CELL + 1.5}" y="${r * CELL + 1.5}" width="${CELL - 3}" height="${CELL - 3}" fill="none" stroke="${COLOR.accent}" stroke-width="2.5" rx="2"/>`,
    );
  }

  // 8) Rahmen
  out.push(renderFrame(p, inp));

  // Offene Reihen (Rechteck-Hilfe)
  for (const pr of inp.proposals) out.push(renderProposal(pr));

  // Verschieben/Einfügen: Probleme markieren (bernsteinfarben, nie rot)
  for (const b of [...inp.moveBad, ...inp.moveBadExtra]) {
    out.push(`<rect x="${b.c * CELL + 1.5}" y="${b.r * CELL + 1.5}" width="${CELL - 3}" height="${CELL - 3}" fill="${COLOR.warnSoft}" stroke="${COLOR.warn}" stroke-width="2.5" rx="2"/>`);
  }
  for (const k of inp.conflicts) {
    const x = k.pos.c * CELL;
    const y = k.pos.r * CELL;
    out.push(
      `<rect x="${x + 1.5}" y="${y + 1.5}" width="${CELL - 3}" height="${CELL - 3}" fill="#fff8e6" stroke="${COLOR.warn}" stroke-width="2.5" rx="2"/>` +
        `<text x="${x + CELL / 2}" y="${y + CELL / 2 + 1}" font-family="${esc(LETTER_FONT)}" font-size="13" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="${COLOR.warn}">${esc(k.existing)}/${esc(k.incoming)}</text>`,
    );
  }
  if (inp.marquee) {
    const m = inp.marquee;
    out.push(`<rect x="${m.x}" y="${m.y}" width="${m.w}" height="${m.h}" fill="rgba(47,107,255,0.07)" stroke="${COLOR.accent}" stroke-width="1.5" stroke-dasharray="6 4" pointer-events="none"/>`);
  }

  // 9) Vorschau beim Ziehen
  if (inp.preview) out.push(renderPreview(inp.preview));

  // 10) Anfasser für die Wortlänge
  if (inp.showHandle && sel) {
    const h = handlePos(sel);
    out.push(
      `<circle class="len-handle" cx="${h.x}" cy="${h.y}" r="6" fill="#fff" stroke="${COLOR.accent}" stroke-width="2.5"/>`,
    );
  }

  return out.join('');
}

/** Kreis um den Buchstaben, Nummer rechts unten; ein Rechteck in Hintergrundfarbe hinter der Zahl
 *  unterbricht den Kreis gleichmäßig (unabhängig von der Form der Ziffern). */
export function solutionMark(x: number, y: number, n: number, bg: string): string {
  const b = solNumBox(n);
  return (
    `<circle cx="${x + SOL.cx}" cy="${y + SOL.cy}" r="${SOL.r}" fill="none" stroke="${COLOR.ink}" stroke-width="${SOL.stroke}" pointer-events="none"/>` +
    `<rect x="${x + b.x}" y="${y + b.y}" width="${b.w}" height="${b.h}" rx="${SOL.numPad}" fill="${bg}" pointer-events="none"/>` +
    `<text x="${x + SOL.numRight}" y="${y + SOL.numY}" font-family="${esc(LETTER_FONT)}" font-size="${SOL.numSize}" font-weight="700" text-anchor="end" fill="${COLOR.ink}" pointer-events="none">${n}</text>`
  );
}

/** Lösungszeile mit aktueller Lage (unter dem Rätsel: rechtsbündig, ggf. verschoben). */
export function solutionRowFor(p: Puzzle): SolRow | null {
  const a = puzzleArea(p) ?? { minR: 0, minC: 0, maxR: p.frame.rows - 1, maxC: p.frame.cols - 1 };
  return solutionRowLayout(p, (a.maxC + 1) * CELL, (a.maxR + 1) * CELL);
}

/** Lösungszeile: im Rätsel oder unter dem Rätsel. */
function renderSolutionRow(p: Puzzle): string {
  const row = solutionRowFor(p);
  if (!row) return '';
  const color = p.solution?.color ?? null;
  const out: string[] = ['<g class="sol-row">'];
  if (row.label) {
    const l = row.label;
    if (l.inline) {
      out.push(`<rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" fill="${color ?? '#e4e7ec'}" stroke="${COLOR.ink}" stroke-width="1"/>`);
      const fit = fitClue(l.text, false);
      const lh = fit.size * 1.08;
      const box = clueTextBox(false, 0);
      const top = l.y + box.y + (box.h - Math.min(fit.lines.length * lh, box.h)) / 2 + fit.size * 0.86;
      fit.lines.forEach((line, j) =>
        out.push(`<text x="${l.x + 3}" y="${top + j * lh}" font-family="${esc(CLUE_FONT)}" font-weight="${CLUE_WEIGHT}" font-stretch="condensed" font-size="${fit.size}" fill="${COLOR.ink}">${esc(plainText(line))}</text>`),
      );
    } else {
      out.push(`<text x="${l.x + l.w - 8}" y="${l.y + CELL / 2 + 5}" font-family="${esc(LETTER_FONT)}" font-size="14" font-weight="700" text-anchor="end" fill="${COLOR.ink}">${esc(l.text)}</text>`);
    }
  }
  for (const bx of row.boxes) {
    out.push(`<rect x="${bx.x}" y="${bx.y}" width="${CELL}" height="${CELL}" fill="${color ?? '#ffffff'}" stroke="${COLOR.ink}" stroke-width="1"/>`);
    out.push(`<text x="${bx.x + SOL.boxNumX}" y="${bx.y + SOL.boxNumY}" font-family="${esc(LETTER_FONT)}" font-size="${SOL.boxNumSize}" font-weight="700" fill="${COLOR.ink}">${bx.n}</text>`);
    const ch = bx.letter || bx.hint;
    if (ch) {
      out.push(`<text x="${bx.x + CELL / 2}" y="${bx.y + CELL / 2 + LETTER_BASELINE}" font-family="${esc(LETTER_FONT)}" font-size="${LETTER_SIZE}" font-weight="600" text-anchor="middle" fill="${bx.letter ? COLOR.letter : '#b4bac4'}">${esc(ch)}</text>`);
    }
  }
  out.push('</g>');
  return out.join('');
}

/** Rahmenanfasser (Weltkoordinaten): rechts, unten, Ecke – entsperrt zusätzlich links, oben. */
export function frameHandles(f: FrameBox, unlocked: boolean): { edge: FrameEdge; x: number; y: number }[] {
  const L = f.left * CELL;
  const T = f.top * CELL;
  const R = (f.left + f.cols) * CELL;
  const B = (f.top + f.rows) * CELL;
  const hs: { edge: FrameEdge; x: number; y: number }[] = [
    { edge: 'right', x: R, y: (T + B) / 2 },
    { edge: 'bottom', x: (L + R) / 2, y: B },
    { edge: 'corner', x: R, y: B },
  ];
  if (unlocked) {
    hs.push({ edge: 'left', x: L, y: (T + B) / 2 }, { edge: 'top', x: (L + R) / 2, y: T }, { edge: 'topleft', x: L, y: T });
  }
  return hs;
}

function renderFrame(p: Puzzle, inp: RenderInput): string {
  const out: string[] = [];
  const W = p.frame.cols * CELL;
  const H = p.frame.rows * CELL;
  const rectMode = p.mode === 'rect';
  const locked = rectMode && !inp.frameUnlocked;
  if (rectMode) {
    out.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="${COLOR.frame}" stroke-width="3" pointer-events="none"/>`);
    if (locked) {
      // links und oben fix: kräftige Kante, nach außen versetzt, damit sie nicht in die Felder ragt
      const fixColor = inp.frameFlash ? COLOR.warn : COLOR.frame;
      const o = inp.frameFlash ? 2.5 : 1.5;
      out.push(`<path d="M ${-o} ${H + 1.5} L ${-o} ${-o} L ${W + 1.5} ${-o}" fill="none" stroke="${fixColor}" stroke-width="${inp.frameFlash ? 7 : 5}" stroke-linecap="square" pointer-events="none"/>`);
    }
    out.push(lockIcon(LOCK_POS.x, LOCK_POS.y, !locked, locked ? (inp.frameFlash ? COLOR.warn : COLOR.frame) : COLOR.accent));
  } else {
    // freies Rätsel: Rahmen nur zur Orientierung
    out.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="${COLOR.frame}" stroke-width="1.5" stroke-dasharray="8 6" opacity="0.55" pointer-events="none"/>`);
  }
  if (inp.framePreview) {
    const f = inp.framePreview;
    const x = f.left * CELL;
    const y = f.top * CELL;
    const w = f.cols * CELL;
    const h = f.rows * CELL;
    out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${COLOR.accent}" stroke-width="2.5" stroke-dasharray="9 6" pointer-events="none"/>`);
    out.push(`<g pointer-events="none"><rect x="${x + w - 64}" y="${y + h + 8}" width="64" height="20" rx="10" fill="${COLOR.accent}"/><text x="${x + w - 32}" y="${y + h + 18.5}" font-family="${esc(LETTER_FONT)}" font-size="11" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="central">${f.cols} × ${f.rows}</text></g>`);
  }
  if (inp.showFrameHandles) {
    const box = inp.framePreview ?? { top: 0, left: 0, rows: p.frame.rows, cols: p.frame.cols };
    for (const h of frameHandles(box, rectMode && inp.frameUnlocked)) {
      const st = `fill="#fff" stroke="${COLOR.frame}" stroke-width="2"`;
      out.push(
        h.edge === 'corner' || h.edge === 'topleft'
          ? `<rect x="${h.x - 6}" y="${h.y - 6}" width="12" height="12" rx="3" ${st}/>`
          : h.edge === 'right' || h.edge === 'left'
            ? `<rect x="${h.x - 4.5}" y="${h.y - 14}" width="9" height="28" rx="4.5" ${st}/>`
            : `<rect x="${h.x - 14}" y="${h.y - 4.5}" width="28" height="9" rx="4.5" ${st}/>`,
      );
    }
  }
  return out.join('');
}

function lockIcon(x: number, y: number, open: boolean, color: string): string {
  const shackle = open
    ? `<path d="M -3 -1 V -5 A 3 3 0 0 1 3 -5 V -4" fill="none" stroke="${color}" stroke-width="1.6"/>`
    : `<path d="M -3 -1 V -3.5 A 3 3 0 0 1 3 -3.5 V -1" fill="none" stroke="${color}" stroke-width="1.6"/>`;
  return `<g transform="translate(${x} ${y})"><circle r="11" fill="transparent"/><rect x="-5" y="-1" width="10" height="8" rx="1.5" fill="${color}"/>${shackle}</g>`;
}

function renderProposal(pr: Proposal): string {
  const cells = pr.run.cells;
  const a = cells[0];
  const b = cells[cells.length - 1];
  const out: string[] = [];
  const color = pr.option ? COLOR.accent : COLOR.warn;
  out.push(
    `<rect x="${a.c * CELL + 3}" y="${a.r * CELL + 3}" width="${(b.c - a.c + 1) * CELL - 6}" height="${(b.r - a.r + 1) * CELL - 6}" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="4 3" rx="4" pointer-events="none"/>`,
  );
  if (pr.option) {
    const c = pr.option.clue;
    const cx = c.c * CELL + CELL / 2;
    const cy = c.r * CELL + CELL / 2;
    out.push(
      `<g pointer-events="none"><rect x="${c.c * CELL + 4}" y="${c.r * CELL + 4}" width="${CELL - 8}" height="${CELL - 8}" rx="5" fill="rgba(47,107,255,0.08)" stroke="${COLOR.accent}" stroke-width="1.5" stroke-dasharray="4 3"/><path d="M ${cx - 6} ${cy} H ${cx + 6} M ${cx} ${cy - 6} V ${cy + 6}" stroke="${COLOR.accent}" stroke-width="2.2" stroke-linecap="round"/></g>`,
    );
  }
  return out.join('');
}

function renderClueCell(p: Puzzle, pos: Pos, inp: RenderInput): string {
  const ws = wordsAtClue(p, pos);
  const x0 = pos.c * CELL;
  const y0 = pos.r * CELL;
  const split = ws.length > 1;
  const parts: string[] = [];
  parts.push(rect(pos.r, pos.c, `fill="${COLOR.clueBg}" stroke="${COLOR.ink}" stroke-width="1"`));
  if (split) {
    parts.push(
      `<line x1="${x0 + 3}" y1="${y0 + CELL / 2}" x2="${x0 + CELL - 3}" y2="${y0 + CELL / 2}" stroke="#fff" stroke-width="0.8" opacity="0.85"/>`,
    );
  }
  ws.forEach((w, i) => {
    const half = (i === 0 ? 0 : 1) as 0 | 1;
    const box = clueTextBox(split, half);
    const fit = fitClue(w.text, split);
    const lh = fit.size * 1.08;
    const total = Math.min(fit.lines.length * lh, box.h);
    const top = y0 + box.y + (box.h - total) / 2 + fit.size * 0.86;
    const cx = x0 + box.x + box.w / 2;
    // Was nicht hineinpasst, wird abgeschnitten („…“) – die Prüfung meldet es
    let lines = fit.lines;
    if (fit.overflow) {
      const max = Math.max(1, Math.floor(box.h / lh));
      if (lines.length > max) lines = [...lines.slice(0, max - 1), lines[max - 1].replace(/-?$/, '') + '…'];
    }
    const tspans = lines
      .map((l, j) => `<tspan x="${cx}" y="${top + j * lh}">${esc(plainText(l))}</tspan>`)
      .join('');
    parts.push(
      `<text class="clue" font-family="${esc(CLUE_FONT)}" font-weight="${CLUE_WEIGHT}" font-stretch="condensed" font-size="${fit.size}" fill="${COLOR.clueText}" text-anchor="middle">${tspans}</text>`,
    );
    // Auswahl
    if (inp.selIds.has(w.id)) {
      const hy = split ? y0 + box.y - 0.5 : y0 + 1.5;
      const hh = split ? CELL / 2 - 2 : CELL - 3;
      parts.push(
        `<rect x="${x0 + 1.5}" y="${hy}" width="${CELL - 3}" height="${hh}" fill="none" stroke="${COLOR.accent}" stroke-width="2.5" rx="2"/>`,
      );
    }
    // Prüfung
    if (inp.validate && wordIssues(p, w).length) {
      // kleiner Punkt ganz in der Ecke, damit er den Text nicht verdeckt
      const my = split ? y0 + box.y + 1.5 : y0 + 3.5;
      parts.push(`<circle cx="${x0 + CELL - 3.5}" cy="${my}" r="2.3" fill="${COLOR.warn}"/>`);
    }
  });
  return parts.join('');
}

/** Pfeile wie in gedruckten Schwedenrätseln: kleine Dreiecke, geknickte mit kurzer Linie. */
/** half: 0 = obere, 1 = untere Hälfte eines geteilten Kästchens, -1 = ungeteilt */
function renderArrow(w: Word, half: number): string {
  const s = startPos(w);
  const x = s.c * CELL;
  const y = s.r * CELL;
  const tri = (pts: number[][]) =>
    `<polygon points="${pts.map((p) => p.join(',')).join(' ')}" fill="${COLOR.ink}"/>`;
  const T = 4.2; // halbe Dreiecksbreite
  const L = 6.5; // Dreieckslänge

  if (isStraight(w)) {
    if (w.dir === 'across') {
      // Frage links daneben, Pfeil nach rechts; bei geteiltem Kästchen auf Höhe der eigenen Hälfte
      const yc = half === 0 ? y + CELL / 4 : half === 1 ? y + (3 * CELL) / 4 : y + CELL / 2;
      return tri([[x, yc - T], [x + L, yc], [x, yc + T]]);
    }
    const xc = x + CELL / 2;
    return tri([[xc - T, y], [xc + T, y], [xc, y + L]]);
  }
  // Geknickte Pfeile wie im Druck: Linie am Zellenrand bis zur Zellenmitte,
  // dort die Spitze in Laufrichtung. Die Außenkante der Spitze fluchtet mit
  // der Außenkante der Linie, damit es wie aus einem Stück wirkt.
  const a = 2.5; // Abstand der Linie vom Zellenrand
  const lw = 1.4; // Linienstärke
  const m = CELL / 2; // Linie endet auf halber Höhe/Breite
  const bar = (bx: number, by: number, bw: number, bh: number) =>
    `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="${COLOR.ink}"/>`;
  switch (w.start) {
    case 'below': // beginnt unter der Frage, läuft nach rechts: Linie von oben bis Mitte
      return bar(x + a, y, lw, m) + tri([[x + a, y + m - T], [x + a + L, y + m], [x + a, y + m + T]]);
    case 'above': // beginnt über der Frage, läuft nach rechts: Linie von unten bis Mitte
      return bar(x + a, y + m, lw, m) + tri([[x + a, y + m - T], [x + a + L, y + m], [x + a, y + m + T]]);
    case 'right': // beginnt rechts der Frage, läuft nach unten: Linie von links bis Mitte
      return bar(x, y + a, m, lw) + tri([[x + m - T, y + a], [x + m + T, y + a], [x + m, y + a + L]]);
    case 'left': // beginnt links der Frage, läuft nach unten: Linie von rechts bis Mitte
      return bar(x + m, y + a, m, lw) + tri([[x + m - T, y + a], [x + m + T, y + a], [x + m, y + a + L]]);
  }
  return '';
}

function renderPreview(pv: Preview): string {
  const out: string[] = [];
  const bad = new Set(pv.badCells.map(posKey));
  const stroke = pv.ok ? COLOR.accent : COLOR.warn;
  const c = pv.shape.clue;
  out.push(
    `<rect x="${c.c * CELL + 1}" y="${c.r * CELL + 1}" width="${CELL - 2}" height="${CELL - 2}" fill="${pv.ok ? 'rgba(22,24,29,0.75)' : COLOR.warnSoft}" stroke="${stroke}" stroke-width="2" rx="2"/>`,
  );
  for (const cell of wordCells(pv.shape)) {
    const isBad = bad.has(posKey(cell));
    out.push(
      `<rect x="${cell.c * CELL + 1.5}" y="${cell.r * CELL + 1.5}" width="${CELL - 3}" height="${CELL - 3}" fill="${isBad ? COLOR.warnSoft : 'rgba(47,107,255,0.08)'}" stroke="${isBad ? COLOR.warn : stroke}" stroke-width="2" stroke-dasharray="5 3" rx="2"/>`,
    );
  }
  for (const cell of pv.badCells) {
    if (wordCells(pv.shape).some((w) => w.r === cell.r && w.c === cell.c) || (cell.r === c.r && cell.c === c.c)) continue;
    out.push(
      `<rect x="${cell.c * CELL + 1.5}" y="${cell.r * CELL + 1.5}" width="${CELL - 3}" height="${CELL - 3}" fill="${COLOR.warnSoft}" stroke="${COLOR.warn}" stroke-width="2" rx="2"/>`,
    );
  }
  for (const cell of pv.extraCells ?? []) {
    out.push(
      `<rect x="${cell.c * CELL + 4}" y="${cell.r * CELL + 4}" width="${CELL - 8}" height="${CELL - 8}" fill="none" stroke="${COLOR.accent}" stroke-width="2" stroke-dasharray="3 3" rx="3"/>`,
    );
  }
  out.push(renderArrow({ ...pv.shape, id: '', text: '' }, -1));
  // Länge anzeigen
  const cells = wordCells(pv.shape);
  const last = cells[cells.length - 1];
  if (last) {
    out.push(
      `<g pointer-events="none"><rect x="${last.c * CELL + CELL - 4}" y="${last.r * CELL + CELL - 4}" width="20" height="16" rx="8" fill="${stroke}"/><text x="${last.c * CELL + CELL + 6}" y="${last.r * CELL + CELL + 4.5}" font-family="${esc(LETTER_FONT)}" font-size="10" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="central">${pv.shape.length}</text></g>`,
    );
  }
  return out.join('');
}

/** Position des Längen-Anfassers: Mitte der Außenkante des letzten Feldes. */
export function handlePos(w: Word): { x: number; y: number } {
  const cells = wordCells(w);
  const last = cells[cells.length - 1];
  return w.dir === 'across'
    ? { x: (last.c + 1) * CELL, y: last.r * CELL + CELL / 2 }
    : { x: last.c * CELL + CELL / 2, y: (last.r + 1) * CELL };
}

export function gridPatternDefs(): string {
  return `<defs><pattern id="grid" width="${CELL}" height="${CELL}" patternUnits="userSpaceOnUse"><path d="M ${CELL} 0 L 0 0 0 ${CELL}" fill="none" stroke="${COLOR.gridLine}" stroke-width="1"/></pattern><pattern id="forcedSoft" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#8a909c"/><line x1="0" y1="0" x2="0" y2="6" stroke="#6b7280" stroke-width="3"/></pattern><pattern id="forced" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#3a3f4b"/><line x1="0" y1="0" x2="0" y2="6" stroke="#16181d" stroke-width="3"/></pattern><pattern id="blockHatch" width="${HATCH_STEP}" height="${HATCH_STEP}" patternUnits="userSpaceOnUse"><rect width="${HATCH_STEP}" height="${HATCH_STEP}" fill="#fff"/><path d="M0 ${HATCH_STEP} L${HATCH_STEP} 0 M-2 2 L2 -2 M${HATCH_STEP - 2} ${HATCH_STEP + 2} L${HATCH_STEP + 2} ${HATCH_STEP - 2}" stroke="${COLOR.hatch}" stroke-width="0.9"/></pattern><pattern id="holes" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="rgba(22,24,29,0.07)" stroke-width="2.5"/></pattern></defs>`;
}

export { key };
export const letterAt = getLetter;
