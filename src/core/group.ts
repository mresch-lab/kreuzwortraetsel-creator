/**
 * Mehrere Wörter gemeinsam verschieben oder einfügen – mit denselben Regeln
 * wie beim Aufziehen. Kein DOM-Code.
 */
import { checkPlacement, key, pruneLetters, wordCells, posKey, type Pos, type Puzzle, type Word } from './model';

/** Ausgeschnittene/kopierte Wörter, Koordinaten relativ zur linken oberen Ecke. */
export interface Clip {
  kind: 'kwr-clip';
  words: Word[];
  letters: Record<string, string>;
}

export interface Conflict {
  pos: Pos;
  /** Buchstabe, der dort schon steht */
  existing: string;
  /** Buchstabe des verschobenen Wortes */
  incoming: string;
}

export interface GroupResult {
  ok: boolean;
  reason?: string;
  /** Rätsel mit den Wörtern an der neuen Stelle (bei Konflikten gewinnt der vorhandene Buchstabe) */
  puzzle: Puzzle;
  bad: Pos[];
  conflicts: Conflict[];
  /** ids der platzierten Wörter */
  ids: string[];
}

/** Buchstaben der Wörter einsammeln (Schlüssel "r,c"). */
export function collectLetters(p: Puzzle, words: Word[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const w of words) for (const c of wordCells(w)) {
    const l = p.letters[posKey(c)];
    if (l) out[posKey(c)] = l;
  }
  return out;
}

/** Rätsel ohne diese Wörter; Buchstaben kreuzender Wörter bleiben erhalten. */
export function without(p: Puzzle, ids: Set<string>): Puzzle {
  const q: Puzzle = structuredClone(p);
  q.words = q.words.filter((w) => !ids.has(w.id));
  pruneLetters(q);
  return q;
}

/** Wörter um (dr, dc) versetzt in `base` einsetzen und prüfen. */
export function placeGroup(
  base: Puzzle,
  words: Word[],
  letters: Record<string, string>,
  dr: number,
  dc: number,
  opts: { frameUnlocked?: boolean } = {},
): GroupResult {
  const q: Puzzle = structuredClone(base);
  const bad: Pos[] = [];
  const conflicts: Conflict[] = [];
  let reason: string | undefined;
  for (const w of words) {
    const moved: Word = { ...w, clue: { r: w.clue.r + dr, c: w.clue.c + dc } };
    const r = checkPlacement(q, moved, opts);
    if (!r.ok) {
      reason ??= r.reason;
      bad.push(...r.badCells);
    }
    q.words.push(moved);
  }
  for (const [k, l] of Object.entries(letters)) {
    const [r, c] = k.split(',').map(Number);
    const nk = key(r + dr, c + dc);
    const ex = q.letters[nk];
    if (ex && ex !== l) conflicts.push({ pos: { r: r + dr, c: c + dc }, existing: ex, incoming: l });
    else q.letters[nk] = l;
  }
  if (conflicts.length) reason ??= 'Andere Buchstaben im Weg (bernsteinfarben markiert)';
  return { ok: !bad.length && !conflicts.length, reason, puzzle: q, bad, conflicts, ids: words.map((w) => w.id) };
}

/** Kopie der Wörter, verschoben, sodass die linke obere Ecke bei 0,0 liegt. */
export function makeClip(p: Puzzle, words: Word[]): Clip | null {
  if (!words.length) return null;
  let minR = Infinity;
  let minC = Infinity;
  for (const w of words) for (const c of [w.clue, ...wordCells(w)]) {
    minR = Math.min(minR, c.r);
    minC = Math.min(minC, c.c);
  }
  const letters: Record<string, string> = {};
  for (const [k, l] of Object.entries(collectLetters(p, words))) {
    const [r, c] = k.split(',').map(Number);
    letters[key(r - minR, c - minC)] = l;
  }
  return {
    kind: 'kwr-clip',
    words: words.map((w) => ({ ...w, clue: { r: w.clue.r - minR, c: w.clue.c - minC } })),
    letters,
  };
}

export function isClip(x: unknown): x is Clip {
  const c = x as Clip;
  return !!c && c.kind === 'kwr-clip' && Array.isArray(c.words) && typeof c.letters === 'object';
}
