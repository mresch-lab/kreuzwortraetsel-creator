/**
 * Lösungswort-Logik (ohne DOM): Zuordnung Buchstabe → Feld, Erhalt der Zuordnung beim Ändern des Wortes,
 * Status pro Buchstabe, automatisches Verteilen.
 */
import { buildIndex, getLetter, posKey, type Pos, type Puzzle, type Solution } from './model';

/**
 * Wort geändert (Zeichen gelöscht, eingefügt, angehängt …): Buchstaben, die erhalten bleiben,
 * behalten ihr Feld. Abgleich über die längste gemeinsame Teilfolge (LCS) von altem und neuem Wort.
 */
export function realignCells(oldWord: string, newWord: string, cells: (Pos | null)[]): (Pos | null)[] {
  const a = oldWord;
  const b = newWord;
  const L: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    }
  }
  const out: (Pos | null)[] = new Array(b.length).fill(null);
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out[j] = cells[i] ?? null;
      i++;
      j++;
    } else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  return out;
}

export type SolState = 'ok' | 'open' | 'missing' | 'mismatch' | 'empty';

export interface SolLetter {
  index: number;
  letter: string;
  cell: Pos | null;
  /** ok = Feld passt · open = noch kein Feld, aber passende vorhanden · missing = Buchstabe kommt im Rätsel
   *  nicht (frei) vor · mismatch = Feld hat inzwischen einen anderen Buchstaben · empty = Feld noch ohne Buchstabe */
  state: SolState;
  /** freie Felder mit diesem Buchstaben */
  candidates: Pos[];
}

/** Felder mit Buchstabe `letter`, die noch keinem Lösungsbuchstaben gehören. */
export function candidatesFor(p: Puzzle, letter: string, except = -1): Pos[] {
  const s = p.solution;
  const used = new Set((s?.cells ?? []).filter((c, i) => c && i !== except).map((c) => posKey(c!)));
  const out: Pos[] = [];
  for (const [k, l] of Object.entries(p.letters)) {
    if (l !== letter || used.has(k)) continue;
    const [r, c] = k.split(',').map(Number);
    out.push({ r, c });
  }
  return out.sort((x, y) => x.r - y.r || x.c - y.c);
}

export function solutionStatus(p: Puzzle): SolLetter[] {
  const s = p.solution;
  if (!s) return [];
  return [...s.target].map((letter, index) => {
    const cell = s.cells[index] ?? null;
    const candidates = candidatesFor(p, letter, index);
    let state: SolState;
    if (cell) {
      const l = getLetter(p, cell);
      state = !l ? 'empty' : l === letter ? 'ok' : 'mismatch';
    } else state = candidates.length ? 'open' : 'missing';
    return { index, letter, cell, state, candidates };
  });
}

/** Ist pos ein Buchstabenfeld (gehört zu einem Wort)? */
export function isLetterCell(p: Puzzle, pos: Pos): boolean {
  return (buildIndex(p).get(posKey(pos))?.letterWords.length ?? 0) > 0;
}

/**
 * Noch offene Buchstaben automatisch zuordnen: jeweils das passende Feld, das am weitesten von den
 * schon gewählten entfernt liegt (gute Streuung übers Rätsel). Gibt die Anzahl neu zugeordneter zurück.
 */
export function autoAssign(s: Solution, p: Puzzle): number {
  let n = 0;
  s.target.split('').forEach((letter, i) => {
    if (s.cells[i]) return;
    const cands = candidatesFor(p, letter, i);
    if (!cands.length) return;
    const chosen = s.cells.filter(Boolean) as Pos[];
    const dist = (c: Pos) => (chosen.length ? Math.min(...chosen.map((x) => Math.abs(x.r - c.r) + Math.abs(x.c - c.c))) : 0);
    let best = cands[0];
    for (const c of cands) if (dist(c) > dist(best)) best = c;
    s.cells[i] = best;
    n++;
  });
  return n;
}
