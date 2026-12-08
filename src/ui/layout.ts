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
  // Kreis um den Buchstaben (Feld = 40 Einheiten)
  cx: 20,
  cy: 20,
  r: 17.5,
  stroke: 1.4,
  // Nummer ganz rechts unten; ihr Rand in Hintergrundfarbe überdeckt den Kreis
  numRight: 37.8, // rechte Kante der Zahl
  numY: 37.8, // Grundlinie der Zahl
  numSize: 11.5,
  numPad: 1.8, // freier Rand um die Zahl (Rechteck in Hintergrundfarbe, unterbricht den Kreis gleichmäßig)
  numEdge: 1, // Abstand der Fläche zum Feldrand (damit die Rahmenlinie frei bleibt)
  numDigitW: 0.556, // Ziffernbreite (× Schriftgröße), für die Fläche hinter mehrstelligen Zahlen
  numCapH: 0.72, // Ziffernhöhe (× Schriftgröße)
  /** Abstand Rätsel → Lösungszeile darunter */
  belowGap: 10,
  /** Nummer in den Kästchen der Lösungszeile (links oben) */
  boxNumX: 3.5,
  boxNumY: 11,
  boxNumSize: 10.5,
  /** Breite der Beschriftung vor der Lösungszeile unter dem Rätsel */
  labelWidth: 120,
};

/** Fläche hinter der Nummer eines Lösungsfelds (relativ zur Feldecke, Zeichen-Einheiten);
 *  reicht nie bis an die Rahmenlinie des Feldes. */
export function solNumBox(n: number): { x: number; y: number; w: number; h: number } {
  const pad = SOL.numPad;
  const x1 = Math.min(SOL.numRight + pad, CELL - SOL.numEdge);
  const y1 = Math.min(SOL.numY + pad, CELL - SOL.numEdge);
  const x0 = SOL.numRight - String(n).length * SOL.numDigitW * SOL.numSize - pad;
  const y0 = SOL.numY - SOL.numCapH * SOL.numSize - pad;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Farben zum Einfärben der Lösungsfelder (bewusst kein Rot) */
export const SOL_COLORS: { name: string; value: string | null }[] = [
  { name: 'keine', value: null },
  { name: 'Orange', value: '#f0a04b' },
  { name: 'Gelb', value: '#f6d55c' },
  { name: 'Hellblau', value: '#9fd3f0' },
  { name: 'Grün', value: '#a8d98a' },
  { name: 'Grau', value: '#c9ced6' },
];

export interface SolBox {
  x: number;
  y: number;
  n: number;
  letter: string;
  /** Buchstabe aus dem vorgegebenen Lösungswort, noch ohne Feld */
  hint: string;
}

/** Umriss der Zeile (Beschriftung + Kästchen) in Weltkoordinaten */
export function solRowBox(row: SolRow): { x0: number; y0: number; x1: number; y1: number } {
  const xs = row.boxes.map((b) => b.x);
  const x0 = Math.min(...xs, row.label ? row.label.x : Infinity);
  const y0 = row.boxes[0].y;
  return { x0, y0, x1: Math.max(...xs) + CELL, y1: y0 + CELL };
}

export interface SolRow {
  label: { x: number; y: number; w: number; h: number; text: string; inline: boolean } | null;
  boxes: SolBox[];
}

/**
 * Lage der Lösungszeile in Weltkoordinaten.
 * right/bottom: rechte untere Ecke des Rätsels – die Zeile steht standardmäßig rechtsbündig darunter.
 */
export function solutionRowLayout(p: Puzzle, right: number, bottom: number): SolRow | null {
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
  const lw = s.label.trim() ? SOL.labelWidth : 0;
  const off = s.offset ?? { x: 0, y: 0 };
  const y0 = bottom + SOL.belowGap + off.y;
  const x0 = right - n * CELL + off.x; // erstes Kästchen; Beschriftung links davor
  return {
    label: lw ? { x: x0 - lw, y: y0, w: lw, h: CELL, text: s.label, inline: false } : null,
    boxes: Array.from({ length: n }, (_, i) => mk(x0 + i * CELL, y0, i)),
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
