/**
 * Auswertungen für die Rechteck-Hilfen: offene Reihen, Füllgrad, Löcher.
 */
import { buildIndex, checkPlacement, inFrame, key, posKey, type Dir, type Pos, type Puzzle, type WordShape } from './model';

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

/**
 * Geschlossene Reihe: kann an keinem Ende mehr wachsen (dort liegt Rahmenrand,
 * ein Fragekästchen oder ein Buchstabe). Nur solche schließt die Automatik.
 */
export function isClosed(p: Puzzle, run: Run): boolean {
  const idx = buildIndex(p);
  const [dr, dc] = run.dir === 'across' ? [0, 1] : [1, 0];
  const first = run.cells[0];
  const last = run.cells[run.cells.length - 1];
  const free = (pos: Pos) => {
    if (p.mode === 'rect' && !inFrame(p, pos)) return false;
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
