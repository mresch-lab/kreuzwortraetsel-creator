import { fitText, type FitOptions, type FitResult, type Measure } from '../core/textfit';
import { isComplete, wordsAtClue, type Puzzle, type Word } from '../core/model';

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
