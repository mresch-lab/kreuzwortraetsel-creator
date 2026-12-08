/**
 * Sperrfelder: leere Felder, die im Druck gefüllt (schraffiert/schwarz/grau) erscheinen,
 * damit niemand sie für Buchstabenfelder hält. Entweder einzeln gesetzt oder automatisch
 * (eingeschlossene Lücken bzw. die ganze Fläche).
 */
import { buildIndex, key, solutionRowCells, wordBounds, type BlockStyle, type Bounds, type FillMode, type Pos, type Puzzle } from './model';

export const DEFAULT_FILL: { style: BlockStyle; auto: FillMode } = { style: 'hatch', auto: 'none' };

export const fillOf = (p: Puzzle) => p.fill ?? DEFAULT_FILL;

/** Belegte Felder: Fragen, Buchstaben, Lösungsreihe im Rätsel. */
export function occupiedKeys(p: Puzzle): Set<string> {
  const s = new Set<string>();
  for (const [k, info] of buildIndex(p)) if (info.clueWords.length || info.letterWords.length) s.add(k);
  for (const c of solutionRowCells(p)) s.add(key(c.r, c.c));
  return s;
}

/** Rätselbereich: Rahmen (Rechteck) bzw. umschließendes Rechteck aller Felder (frei). */
export function puzzleArea(p: Puzzle): Bounds | null {
  if (p.mode === 'rect') return { minR: 0, minC: 0, maxR: p.frame.rows - 1, maxC: p.frame.cols - 1 };
  const b = wordBounds(p);
  const cells: Pos[] = [...solutionRowCells(p), ...(p.blocked ?? []).map(toPos)];
  if (!b && !cells.length) return null;
  const a = b ? { ...b } : { minR: cells[0].r, minC: cells[0].c, maxR: cells[0].r, maxC: cells[0].c };
  for (const c of cells) {
    a.minR = Math.min(a.minR, c.r);
    a.minC = Math.min(a.minC, c.c);
    a.maxR = Math.max(a.maxR, c.r);
    a.maxC = Math.max(a.maxC, c.c);
  }
  return a;
}

const toPos = (k: string): Pos => {
  const [r, c] = k.split(',').map(Number);
  return { r, c };
};

/** Einzeln gesetzte Sperrfelder, die (noch) frei sind. */
export function explicitBlocked(p: Puzzle): Set<string> {
  const occ = occupiedKeys(p);
  const a = p.mode === 'rect' ? puzzleArea(p)! : null;
  return new Set(
    (p.blocked ?? []).filter((k) => {
      const { r, c } = toPos(k);
      return !occ.has(k) && (!a || (r >= a.minR && r <= a.maxR && c >= a.minC && c <= a.maxC));
    }),
  );
}

/**
 * Felder, die automatisch gefüllt werden.
 * holes: leere Felder, die von außen nicht erreichbar sind (im Rechteck-Modus alle im Rahmen).
 * all: alle leeren Felder im Rätselbereich.
 */
export function autoFilled(p: Puzzle, mode: FillMode = fillOf(p).auto): Set<string> {
  const out = new Set<string>();
  const a = puzzleArea(p);
  if (mode === 'none' || !a) return out;
  const occ = occupiedKeys(p);
  const blocked = new Set(p.blocked ?? []);
  const empty = (r: number, c: number) => !occ.has(key(r, c)) && !blocked.has(key(r, c));
  if (mode === 'all' || p.mode === 'rect') {
    for (let r = a.minR; r <= a.maxR; r++) for (let c = a.minC; c <= a.maxC; c++) if (empty(r, c)) out.add(key(r, c));
    return out;
  }
  // Von einem Ring außen um den Bereich durch leere Felder fluten; nicht erreichte = Lücken
  const inside = (r: number, c: number) => r >= a.minR - 1 && r <= a.maxR + 1 && c >= a.minC - 1 && c <= a.maxC + 1;
  const seen = new Set<string>();
  const stack: Pos[] = [];
  for (let r = a.minR - 1; r <= a.maxR + 1; r++) {
    stack.push({ r, c: a.minC - 1 }, { r, c: a.maxC + 1 });
  }
  for (let c = a.minC; c <= a.maxC; c++) stack.push({ r: a.minR - 1, c }, { r: a.maxR + 1, c });
  while (stack.length) {
    const { r, c } = stack.pop()!;
    const k = key(r, c);
    if (seen.has(k) || !inside(r, c) || !empty(r, c)) continue;
    seen.add(k);
    stack.push({ r: r + 1, c }, { r: r - 1, c }, { r, c: c + 1 }, { r, c: c - 1 });
  }
  for (let r = a.minR; r <= a.maxR; r++) {
    for (let c = a.minC; c <= a.maxC; c++) if (empty(r, c) && !seen.has(key(r, c))) out.add(key(r, c));
  }
  return out;
}

/** Alle gefüllt darzustellenden Felder. */
export function filledCells(p: Puzzle): Pos[] {
  return [...explicitBlocked(p), ...autoFilled(p)].map(toPos);
}

/** Sperrfelder entfernen, auf denen inzwischen etwas steht (Wort darübergezogen o. Ä.). */
export function pruneBlocked(p: Puzzle): void {
  if (!p.blocked) return;
  const occ = occupiedKeys(p);
  p.blocked = p.blocked.filter((k) => !occ.has(k));
  if (!p.blocked.length) delete p.blocked;
}

/** Sperrfeld an/aus. Gibt den neuen Zustand zurück. */
export function toggleBlocked(p: Puzzle, pos: Pos): boolean {
  const k = key(pos.r, pos.c);
  const list = p.blocked ?? [];
  const on = !list.includes(k);
  p.blocked = on ? [...list, k] : list.filter((x) => x !== k);
  if (!p.blocked.length) delete p.blocked;
  return on;
}

/**
 * Kanten zwischen zwei benachbarten dunklen Feldern (Fragekästchen, schwarze Sperrfelder).
 * Dort kommt eine weiße Trennlinie hin, damit man die Felder auseinanderhalten kann.
 * Jede Kante einmal: zum rechten bzw. unteren Nachbarn.
 */
export function darkEdges(p: Puzzle): { r: number; c: number; side: 'right' | 'below' }[] {
  const dark = new Set<string>();
  for (const w of p.words) dark.add(key(w.clue.r, w.clue.c));
  if (fillOf(p).style === 'black') for (const f of filledCells(p)) dark.add(key(f.r, f.c));
  const out: { r: number; c: number; side: 'right' | 'below' }[] = [];
  for (const k of dark) {
    const { r, c } = toPos(k);
    if (dark.has(key(r, c + 1))) out.push({ r, c, side: 'right' });
    if (dark.has(key(r + 1, c))) out.push({ r, c, side: 'below' });
  }
  return out;
}
