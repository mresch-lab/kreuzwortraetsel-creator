import { fitText, setHyphenator, type FitOptions, type FitResult, type Measure } from '../core/textfit';
import { Hyphenator } from '../core/hyphen';
import { isComplete, solutionLength, solutionLetters, wordsAtClue, type Puzzle, type Word } from '../core/model';

/** Kantenlänge eines Feldes in Zeichen-Einheiten (SVG). */
export const CELL = 40;

/** Schrift der Fragekästchen – schmal und fett wie in gedruckten Rätseln. */
export const CLUE_FONT = "'Arial Narrow', 'Roboto Condensed', 'Liberation Sans Narrow', 'Helvetica Neue', Arial, sans-serif";
export const CLUE_WEIGHT = 700;
export const LETTER_FONT = "'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Textbereich im Fragekästchen (relativ zur linken oberen Ecke des Feldes). */
export function clueTextBox(split: boolean, half: 0 | 1): Box {
  if (!split) return { x: 2.5, y: 2.5, w: CELL - 5, h: CELL - 5 };
  return { x: 2.5, y: half === 0 ? 1.5 : CELL / 2 + 1.5, w: CELL - 5, h: CELL / 2 - 3 };
}

const ctx = document.createElement('canvas').getContext('2d')!;
const measureCache = new Map<string, number>();

function measure(text: string, size: number): number {
  const k = `${size}|${text}`;
  let v = measureCache.get(k);
  if (v === undefined) {
    ctx.font = `${CLUE_WEIGHT} ${size}px ${CLUE_FONT}`;
    // schmale Schnitte bevorzugen, wo der Browser das kann
    (ctx as unknown as { fontStretch?: string }).fontStretch = 'condensed';
    v = ctx.measureText(text).width;
    if (measureCache.size > 20000) measureCache.clear();
    measureCache.set(k, v);
  }
  return v;
}

const fitCache = new Map<string, FitResult>();

/** Größen für Fragetexte (in Zeichen-Einheiten, Feld = 40). */
export function clueFitOptions(split: boolean): FitOptions {
  return {
    maxSize: split ? 7.5 : 9, // geteilte Kästchen etwas kleiner
    minSize: split ? 6 : 6.5, // kleiner wäre im Druck kaum lesbar
    step: 0.25,
    lineHeight: 1.08,
  };
}

/** Fragetext setzen – mit beliebiger Messfunktion (Bildschirm oder PDF). */
export function fitClueWith(text: string, split: boolean, m: Measure): FitResult {
  const b = clueTextBox(split, 0);
  return fitText(text, b.w, b.h, m, clueFitOptions(split));
}

export function fitClue(text: string, split: boolean): FitResult {
  const k = `${split ? 1 : 0}|${text}`;
  let r = fitCache.get(k);
  if (!r) {
    r = fitClueWith(text, split, measure);
    if (fitCache.size > 5000) fitCache.clear();
    fitCache.set(k, r);
  }
  return r;
}

export function isSplit(p: Puzzle, w: Word): boolean {
  return wordsAtClue(p, w.clue).length > 1;
}

export type IssueKind = 'noClue' | 'incomplete' | 'overflow' | 'short';

export const ISSUE_LABEL: Record<IssueKind, string> = {
  noClue: 'Frage fehlt',
  incomplete: 'unvollständig',
  overflow: 'Frage zu lang',
  short: 'zu kurz',
};

export function wordIssues(p: Puzzle, w: Word): IssueKind[] {
  const out: IssueKind[] = [];
  if (!w.text.trim()) out.push('noClue');
  else if (fitClue(w.text, isSplit(p, w)).overflow) out.push('overflow');
  if (w.length < 2) out.push('short');
  if (!isComplete(p, w)) out.push('incomplete');
  return out;
}

// ---- Lösungswort (Kreis mit Lücke rechts unten, Zahl in der Lücke) ----
/** Maße in Zeichen-Einheiten (Feld = 40), gelten für Bildschirm und PDF */
export const SOL = {
  cx: 20,
  cy: 19.5,
  r: 16,
  /** Lücke im Kreis zwischen diesen Winkeln (Grad, 0 = rechts, im Uhrzeigersinn) */
  gapFrom: 14,
  gapTo: 76,
  stroke: 1.4,
  numX: 32.2,
  numY: 36.6, // Grundlinie der Zahl
  numSize: 10.5,
  /** Nummer in den Kästchen der Lösungszeile (links oben) */
  boxNumX: 3.5,
  boxNumY: 11,
  boxNumSize: 9.5,
  /** Breite der Beschriftung vor der Lösungszeile unter dem Rätsel */
  labelWidth: 120,
};

/** Farben zum Einfärben der Lösungsfelder (bewusst kein Rot) */
export const SOL_COLORS: { name: string; value: string | null }[] = [
  { name: 'keine', value: null },
  { name: 'Orange', value: '#f0a04b' },
  { name: 'Gelb', value: '#f6d55c' },
  { name: 'Hellblau', value: '#9fd3f0' },
  { name: 'Grün', value: '#a8d98a' },
  { name: 'Grau', value: '#c9ced6' },
];

export function solArcPoints(x: number, y: number): { start: [number, number]; end: [number, number] } {
  const pt = (deg: number): [number, number] => {
    const a = (deg * Math.PI) / 180;
    return [x + SOL.cx + SOL.r * Math.cos(a), y + SOL.cy + SOL.r * Math.sin(a)];
  };
  return { start: pt(SOL.gapTo), end: pt(SOL.gapFrom + 360) };
}

export interface SolBox {
  x: number;
  y: number;
  n: number;
  letter: string;
  /** Buchstabe aus dem vorgegebenen Lösungswort, noch ohne Feld */
  hint: string;
}

export interface SolRow {
  label: { x: number; y: number; w: number; h: number; text: string; inline: boolean } | null;
  boxes: SolBox[];
}

/**
 * Lage der Lösungszeile in Weltkoordinaten.
 * bottom/left: untere linke Ecke des gedruckten Bereichs (für „unter dem Rätsel“).
 */
export function solutionRowLayout(p: Puzzle, left: number, bottom: number): SolRow | null {
  const s = p.solution;
  if (!s || s.display === 'none') return null;
  const n = solutionLength(s);
  if (!n) return null;
  const letters = solutionLetters(p);
  const target = s.target ?? '';
  const mk = (x: number, y: number, i: number): SolBox => ({
    x,
    y,
    n: i + 1,
    letter: letters[i] ?? '',
    hint: !letters[i] && target[i] ? target[i] : '',
  });
  if (s.display === 'inline') {
    if (!s.inline) return null;
    const x0 = s.inline.c * CELL;
    const y0 = s.inline.r * CELL;
    return {
      label: { x: x0, y: y0, w: CELL, h: CELL, text: s.label, inline: true },
      boxes: Array.from({ length: n }, (_, i) => mk(x0 + (i + 1) * CELL, y0, i)),
    };
  }
  const y0 = bottom + CELL * 0.6;
  const lw = s.label.trim() ? SOL.labelWidth : 0;
  return {
    label: lw ? { x: left, y: y0, w: lw, h: CELL, text: s.label, inline: false } : null,
    boxes: Array.from({ length: n }, (_, i) => mk(left + lw + i * CELL, y0, i)),
  };
}

/** Silbentrennung laden (data/trennung.js per <script>, funktioniert ohne Server). */
export function loadHyphenation(onReady: () => void): void {
  const w = window as unknown as { KWR_HYPHEN?: { compound: string; syllable: string } };
  const init = () => {
    if (!w.KWR_HYPHEN) return;
    const h = new Hyphenator(w.KWR_HYPHEN);
    setHyphenator((word) => h.split(word));
    fitCache.clear();
    onReady();
  };
  if (w.KWR_HYPHEN) return init();
  const s = document.createElement('script');
  s.src = 'data/trennung.js';
  s.onload = init;
  document.head.appendChild(s);
}
