/**
 * Auswertungen für die Rechteck-Hilfen: offene Reihen, Füllgrad, Löcher.
 */
import { buildIndex, checkPlacement, inFrame, isComplete, key, posKey, solutionRowCells, wordCells, type Dir, type Pos, type Puzzle, type Word, type WordShape } from './model';

export interface Run {
  dir: Dir;
  cells: Pos[];
}

/**
 * Offene Reihen: zusammenhängende Buchstabenfelder (mind. 2) in einer Richtung,
 * die noch zu keinem Wort in dieser Richtung gehören – entstehen durch Kreuzungen.
 */
export function openRuns(p: Puzzle): Run[] {
  const idx = buildIndex(p);
  const isLetter = (r: number, c: number) => (idx.get(key(r, c))?.letterWords.length ?? 0) > 0;
  const out: Run[] = [];
  for (const [k, info] of idx) {
    if (!info.letterWords.length) continue;
    const [r, c] = k.split(',').map(Number);
    for (const dir of ['across', 'down'] as Dir[]) {
      const [dr, dc] = dir === 'across' ? [0, 1] : [1, 0];
      if (isLetter(r - dr, c - dc)) continue; // nur am Anfang einer Reihe starten
      const cells: Pos[] = [];
      for (let i = 0; isLetter(r + dr * i, c + dc * i); i++) cells.push({ r: r + dr * i, c: c + dc * i });
      if (cells.length < 2) continue;
      const covered = idx.get(posKey(cells[0]))!.letterWords.some((w) => w.dir === dir);
      if (!covered) out.push({ dir, cells });
    }
  }
  return out;
}

/** Mögliche Fragekästchen für eine offene Reihe – gerader Pfeil zuerst. */
export function clueOptions(p: Puzzle, run: Run): WordShape[] {
  const { r, c } = run.cells[0];
  const length = run.cells.length;
  const opts: WordShape[] =
    run.dir === 'across'
      ? [
          { clue: { r, c: c - 1 }, start: 'right', dir: 'across', length },
          { clue: { r: r - 1, c }, start: 'below', dir: 'across', length },
          { clue: { r: r + 1, c }, start: 'above', dir: 'across', length },
        ]
      : [
          { clue: { r: r - 1, c }, start: 'below', dir: 'down', length },
          { clue: { r, c: c - 1 }, start: 'right', dir: 'down', length },
          { clue: { r, c: c + 1 }, start: 'left', dir: 'down', length },
        ];
  return opts.filter((o) => checkPlacement(p, o).ok);
}

export interface FrameStats {
  total: number;
  /** belegte Felder im Rahmen (Frage oder Buchstabe) */
  filled: number;
  letters: number;
  /** Buchstaben, die zu zwei Wörtern gehören */
  checked: number;
  holes: Pos[];
}

export function frameStats(p: Puzzle): FrameStats {
  const idx = buildIndex(p);
  const solRow = new Set([...solutionRowCells(p).map(posKey), ...(p.blocked ?? [])]);
  const holes: Pos[] = [];
  let filled = 0;
  let letters = 0;
  let checked = 0;
  for (let r = 0; r < p.frame.rows; r++) {
    for (let c = 0; c < p.frame.cols; c++) {
      const info = idx.get(key(r, c));
      const isClue = !!info?.clueWords.length;
      const n = info?.letterWords.length ?? 0;
      if (isClue || n || solRow.has(key(r, c))) filled++;
      else holes.push({ r, c });
      if (n) letters++;
      if (n >= 2) checked++;
    }
  }
  return { total: p.frame.rows * p.frame.cols, filled, letters, checked, holes };
}

/**
 * Geschlossene Reihe: kann an keinem Ende mehr wachsen (dort liegt Rahmenrand,
 * ein Fragekästchen oder ein Buchstabe). Nur solche schließt die Automatik.
 */
export function isClosed(p: Puzzle, run: Run): boolean {
  const idx = buildIndex(p);
  const [dr, dc] = run.dir === 'across' ? [0, 1] : [1, 0];
  const first = run.cells[0];
  const last = run.cells[run.cells.length - 1];
  const blocked = new Set(p.blocked ?? []);
  const free = (pos: Pos) => {
    if (p.mode === 'rect' && !inFrame(p, pos)) return false;
    if (blocked.has(posKey(pos))) return false;
    const info = idx.get(posKey(pos));
    return !info || (info.clueWords.length === 0 && info.letterWords.length === 0);
  };
  return !free({ r: first.r - dr, c: first.c - dc }) && !free({ r: last.r + dr, c: last.c + dc });
}

/**
 * „+“ ziehen: Frage an Zielfeld t setzen und die Reihe nach hinten bis dorthin verlängern.
 * Gerade dahinter = gerader Pfeil, eine Spalte/Zeile daneben = geknickter Pfeil.
 */
export function extendRunShape(run: Run, t: Pos): WordShape | null {
  const first = run.cells[0];
  const last = run.cells[run.cells.length - 1];
  if (run.dir === 'down') {
    if (t.c === first.c && t.r < first.r) return { clue: t, start: 'below', dir: 'down', length: last.r - t.r };
    if (t.c === first.c - 1 && t.r <= first.r) return { clue: t, start: 'right', dir: 'down', length: last.r - t.r + 1 };
    if (t.c === first.c + 1 && t.r <= first.r) return { clue: t, start: 'left', dir: 'down', length: last.r - t.r + 1 };
  } else {
    if (t.r === first.r && t.c < first.c) return { clue: t, start: 'right', dir: 'across', length: last.c - t.c };
    if (t.r === first.r - 1 && t.c <= first.c) return { clue: t, start: 'below', dir: 'across', length: last.c - t.c + 1 };
    if (t.r === first.r + 1 && t.c <= first.c) return { clue: t, start: 'above', dir: 'across', length: last.c - t.c + 1 };
  }
  return null;
}

/**
 * Pflicht-Fragekästchen (Rechteck-Rätsel): leere Felder im Rahmen, die kein Buchstabe
 * mehr werden können – dort muss früher oder später ein Fragekästchen hin.
 * Ein Feld ist „Pflicht“, wenn es als Buchstabe
 *  - ein fertiges Wort verlängern würde (z. B. unter dem T von ARMBRUST) oder
 *  - eine Buchstabenreihe ergäbe, für die es keinen Platz für eine Frage gibt.
 */
/**
 * hard = dort kann wirklich kein Buchstabe stehen (keine Frage möglich, oder es würden Wörter verschmelzen);
 * soft = ein Buchstabe würde nur ein fertiges Wort am Ende verlängern – erlaubt, wenn man das Wort bewusst verlängert.
 */
export interface ForcedCell extends Pos {
  hard: boolean;
}

export function forcedClueCells(p: Puzzle): ForcedCell[] {
  if (p.mode !== 'rect') return [];
  const idx = buildIndex(p);
  const isLetter = (r: number, c: number) => (idx.get(key(r, c))?.letterWords.length ?? 0) > 0;
  const out: ForcedCell[] = [];
  // Lösungsreihe und Sperrfelder sind schon „kein Buchstabe“
  const solRow = new Set([...solutionRowCells(p).map(posKey), ...(p.blocked ?? [])]);
  for (let r = 0; r < p.frame.rows; r++) {
    for (let c = 0; c < p.frame.cols; c++) {
      const info = idx.get(key(r, c));
      if (info && (info.clueWords.length || info.letterWords.length)) continue;
      if (solRow.has(key(r, c))) continue;
      const f = forcedAt(p, idx, isLetter, { r, c });
      if (f) out.push({ r, c, hard: f === 'hard' });
    }
  }
  return out;
}

function forcedAt(
  p: Puzzle,
  idx: ReturnType<typeof buildIndex>,
  isLetter: (r: number, c: number) => boolean,
  x: Pos,
): 'hard' | 'soft' | null {
  let result: 'hard' | 'soft' | null = null;
  for (const dir of ['across', 'down'] as Dir[]) {
    const [dr, dc] = dir === 'across' ? [0, 1] : [1, 0];
    const cells: Pos[] = [];
    let r = x.r - dr;
    let c = x.c - dc;
    while (isLetter(r, c)) {
      cells.unshift({ r, c });
      r -= dr;
      c -= dc;
    }
    cells.push(x);
    r = x.r + dr;
    c = x.c + dc;
    while (isLetter(r, c)) {
      cells.push({ r, c });
      r += dr;
      c += dc;
    }
    if (cells.length < 2) continue;
    // gehört ein Teil der Reihe schon zu einem Wort in dieser Richtung?
    const words = new Set<Word>();
    for (const cell of cells) for (const w of idx.get(posKey(cell))?.letterWords ?? []) if (w.dir === dir) words.add(w);
    if (words.size) {
      // nur ein fertiges Wort am Ende zu verlängern wäre unsinnig; am Anfang geht es gar nicht
      for (const w of words) {
        const wc = wordCells(w);
        const atEnd = wc[wc.length - 1].r + dr === x.r && wc[wc.length - 1].c + dc === x.c;
        if (!atEnd || words.size > 1) return 'hard';
        if (isComplete(p, w)) result = 'soft';
      }
      continue;
    }
    // offene Reihe: gibt es irgendwo im Rahmen Platz für die Frage?
    const opts = clueOptions(p, { dir, cells }).filter((o) => inFrame(p, o.clue));
    if (!opts.length) return 'hard';
  }
  return result;
}
