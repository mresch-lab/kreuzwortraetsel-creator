/**
 * Auswertungen für die Rechteck-Hilfen: offene Reihen, Füllgrad, Löcher.
 */
import { buildIndex, checkPlacement, key, posKey, type Dir, type Pos, type Puzzle, type WordShape } from './model';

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
  const holes: Pos[] = [];
  let filled = 0;
  let letters = 0;
  let checked = 0;
  for (let r = 0; r < p.frame.rows; r++) {
    for (let c = 0; c < p.frame.cols; c++) {
      const info = idx.get(key(r, c));
      const isClue = !!info?.clueWords.length;
      const n = info?.letterWords.length ?? 0;
      if (isClue || n) filled++;
      else holes.push({ r, c });
      if (n) letters++;
      if (n >= 2) checked++;
    }
  }
  return { total: p.frame.rows * p.frame.cols, filled, letters, checked, holes };
}
