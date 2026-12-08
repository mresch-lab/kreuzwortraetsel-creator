/**
 * Datenmodell und Regeln des Schwedenrätsels.
 * Kein DOM-Code hier: alles, was das Rätsel selbst betrifft, lebt in src/core/.
 */

export type Dir = 'across' | 'down';
/** Auf welcher Seite des Fragekästchens das Wort beginnt. */
export type Side = 'right' | 'below' | 'above' | 'left';

export interface Pos {
  r: number;
  c: number;
}

export interface Word {
  id: string;
  /** Position des Fragekästchens */
  clue: Pos;
  start: Side;
  dir: Dir;
  length: number;
  /** Fragetext. „|“ markiert eine mögliche Trennstelle, „\n“ einen festen Umbruch. */
  text: string;
}

export interface Frame {
  rows: number;
  cols: number;
}

/**
 * free: Rahmen ist nur Orientierung, man darf überall bauen.
 * rect: Rechteck-Rätsel – Rahmen links/oben fix, wächst nach rechts/unten mit.
 */
export type Mode = 'free' | 'rect';

/**
 * Lösungswort: Das Wort selbst gibt Länge und Reihenfolge vor. Jeder Buchstabe bekommt ein Feld im Rätsel
 * (cells[i] gehört zu target[i]; null = noch nicht zugeordnet). Nummer = Position im Wort.
 */
export interface Solution {
  /** das Lösungswort in Rätselform, z. B. „LEINWAND“ */
  target: string;
  cells: (Pos | null)[];
  /** below = eigene Zeile unter dem Rätsel, inline = Reihe im Rätsel, none = nicht anzeigen */
  display: 'below' | 'inline' | 'none';
  /** below: Verschiebung gegenüber dem Standardplatz (rechtsbündig unter dem Rätsel), Zeichen-Einheiten */
  offset?: { x: number; y: number };
  /** inline: Feld der Beschriftung, die Kästchen folgen rechts daneben */
  inline?: Pos;
  /** Beschriftung, z. B. „Lösungswort:“ oder „Wappen von …“ */
  label: string;
  /** Lösungsfelder einfärben (null = nicht einfärben) */
  color: string | null;
}

/** Darstellung von Sperrfeldern */
export type BlockStyle = 'hatch' | 'black' | 'gray';
/** Leere Felder automatisch füllen: nie, nur eingeschlossene Lücken, alle im Rätselbereich */
export type FillMode = 'none' | 'holes' | 'all';

export interface Puzzle {
  version: 1;
  mode: Mode;
  /** Titel fürs PDF (optional) */
  title?: string;
  solution?: Solution;
  frame: Frame;
  words: Word[];
  /** Buchstaben pro Feld, Schlüssel "r,c". Leere Felder haben keinen Eintrag. */
  letters: Record<string, string>;
  /** Sperrfelder (Schlüssel "r,c"): leere Felder, die gefüllt gedruckt werden */
  blocked?: string[];
  /** Aussehen der Sperrfelder und automatisches Füllen leerer Felder */
  fill?: { style: BlockStyle; auto: FillMode };
}

export type WordShape = Omit<Word, 'id' | 'text'> & { id?: string };

export const key = (r: number, c: number): string => `${r},${c}`;
export const posKey = (p: Pos): string => key(p.r, p.c);

const SIDE_OFFSET: Record<Side, Pos> = {
  right: { r: 0, c: 1 },
  below: { r: 1, c: 0 },
  above: { r: -1, c: 0 },
  left: { r: 0, c: -1 },
};

export const DIR_STEP: Record<Dir, Pos> = {
  across: { r: 0, c: 1 },
  down: { r: 1, c: 0 },
};

/** Die 6 erlaubten Pfeilvarianten (siehe KONZEPT.md). */
export const VALID_ARROWS: ReadonlyArray<readonly [Side, Dir]> = [
  ['right', 'across'],
  ['below', 'down'],
  ['below', 'across'],
  ['above', 'across'],
  ['right', 'down'],
  ['left', 'down'],
];

export function isValidArrow(start: Side, dir: Dir): boolean {
  return VALID_ARROWS.some(([s, d]) => s === start && d === dir);
}

export function isStraight(w: Pick<Word, 'start' | 'dir'>): boolean {
  return (w.start === 'right' && w.dir === 'across') || (w.start === 'below' && w.dir === 'down');
}

export function startPos(w: Pick<Word, 'clue' | 'start'>): Pos {
  const o = SIDE_OFFSET[w.start];
  return { r: w.clue.r + o.r, c: w.clue.c + o.c };
}

export function wordCells(w: Pick<Word, 'clue' | 'start' | 'dir' | 'length'>): Pos[] {
  const s = startPos(w);
  const st = DIR_STEP[w.dir];
  const out: Pos[] = [];
  for (let i = 0; i < w.length; i++) out.push({ r: s.r + st.r * i, c: s.c + st.c * i });
  return out;
}

export function newPuzzle(rows: number, cols: number, mode: Mode = 'rect'): Puzzle {
  return { version: 1, mode, frame: { rows, cols }, words: [], letters: {} };
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export interface CellInfo {
  clueWords: Word[];
  letterWords: Word[];
}

/** Welche Wörter liegen auf welchem Feld? */
export function buildIndex(p: Puzzle, ignoreId?: string): Map<string, CellInfo> {
  const idx = new Map<string, CellInfo>();
  const get = (k: string) => {
    let i = idx.get(k);
    if (!i) idx.set(k, (i = { clueWords: [], letterWords: [] }));
    return i;
  };
  for (const w of p.words) {
    if (w.id === ignoreId) continue;
    get(posKey(w.clue)).clueWords.push(w);
    for (const c of wordCells(w)) get(posKey(c)).letterWords.push(w);
  }
  return idx;
}

export function findWord(p: Puzzle, id: string | null | undefined): Word | undefined {
  return id ? p.words.find((w) => w.id === id) : undefined;
}

export function getLetter(p: Puzzle, pos: Pos): string {
  return p.letters[posKey(pos)] ?? '';
}

export function wordLetters(p: Puzzle, w: Word): string[] {
  return wordCells(w).map((c) => getLetter(p, c));
}

export function isComplete(p: Puzzle, w: Word): boolean {
  return wordLetters(p, w).every((l) => l !== '');
}

/** Felder des Wortes, die schon durch ein kreuzendes Wort mit Buchstaben belegt sind. */
export function fixedIndices(p: Puzzle, w: Word): Set<number> {
  const idx = buildIndex(p, w.id);
  const out = new Set<number>();
  wordCells(w).forEach((c, i) => {
    const info = idx.get(posKey(c));
    if (info && info.letterWords.length > 0 && getLetter(p, c) !== '') out.add(i);
  });
  return out;
}

export interface PlacementResult {
  ok: boolean;
  reason?: string;
  badCells: Pos[];
  /** Wörter, die nur deshalb im Weg sind, weil sie am Ende verlängert würden (automatisch lösbar) */
  extendIds?: string[];
  /** es gibt auch andere Probleme als „würde verlängert“ */
  otherFail?: boolean;
}

export const FRAME_FIXED_MSG = 'Der Rahmen ist links und oben fix – nach rechts und unten wächst er mit';

export function inFrame(p: Puzzle, pos: Pos): boolean {
  return pos.r >= 0 && pos.c >= 0 && pos.r < p.frame.rows && pos.c < p.frame.cols;
}

/** Kleinster Rahmen, der allen Inhalt (ab 0,0) umfasst. */
export function minFrame(p: Puzzle): Frame {
  let rows = 1;
  let cols = 1;
  for (const c of solutionRowCells(p)) {
    rows = Math.max(rows, c.r + 1);
    cols = Math.max(cols, c.c + 1);
  }
  for (const w of p.words) {
    for (const c of [w.clue, ...wordCells(w)]) {
      rows = Math.max(rows, c.r + 1);
      cols = Math.max(cols, c.c + 1);
    }
  }
  return { rows, cols };
}

/** Rechteck-Modus: Rahmen wächst nach rechts/unten mit dem Inhalt mit. */
export function growFrame(p: Puzzle): void {
  const m = minFrame(p);
  p.frame = { rows: Math.max(p.frame.rows, m.rows), cols: Math.max(p.frame.cols, m.cols) };
}

/** Ganzes Rätsel verschieben (z. B. damit nichts links/oberhalb des Rahmens liegt). */
export function translate(p: Puzzle, dr: number, dc: number): void {
  if (!dr && !dc) return;
  for (const w of p.words) w.clue = { r: w.clue.r + dr, c: w.clue.c + dc };
  const letters: Record<string, string> = {};
  for (const [k, v] of Object.entries(p.letters)) {
    const [r, c] = k.split(',').map(Number);
    letters[key(r + dr, c + dc)] = v;
  }
  p.letters = letters;
  if (p.blocked) {
    p.blocked = p.blocked.map((k) => {
      const [r, c] = k.split(',').map(Number);
      return key(r + dr, c + dc);
    });
  }
  if (p.solution) {
    p.solution.cells = p.solution.cells.map((c) => (c ? { r: c.r + dr, c: c.c + dc } : null));
    if (p.solution.inline) p.solution.inline = { r: p.solution.inline.r + dr, c: p.solution.inline.c + dc };
  }
}

/**
 * Darf dieses Wort so ins Rätsel? Wird für die Vorschau beim Ziehen und
 * beim Ändern der Wortlänge verwendet. Mit `cand.id` wird das bestehende
 * Wort selbst ignoriert (Längenänderung).
 */
export function checkPlacement(p: Puzzle, cand: WordShape, opts: { frameUnlocked?: boolean } = {}): PlacementResult {
  const bad: Pos[] = [];
  let reason: string | undefined;
  let otherFail = false;
  const extendIds: string[] = [];
  const fail = (msg: string, ...cells: Pos[]) => {
    reason ??= msg;
    bad.push(...cells);
    otherFail = true;
  };

  if (!isValidArrow(cand.start, cand.dir)) {
    return { ok: false, reason: 'Diese Pfeilrichtung gibt es nicht', badCells: [] };
  }

  const idx = buildIndex(p, cand.id);
  const cells = wordCells(cand);
  const clueK = posKey(cand.clue);

  if (cand.length < 2) fail('Ein Wort braucht mindestens 2 Buchstaben', ...cells);

  // Lösungsreihe im Rätsel ist belegt
  const solRow = new Set(solutionRowCells(p).map(posKey));
  if (solRow.size) {
    for (const pos of [cand.clue, ...cells]) if (solRow.has(posKey(pos))) fail('Hier liegt die Lösungsreihe', pos);
  }

  if (p.mode === 'rect' && !opts.frameUnlocked) {
    for (const pos of [cand.clue, ...cells]) {
      if (pos.r < 0 || pos.c < 0) fail(FRAME_FIXED_MSG, pos);
    }
  }

  // Fragekästchen
  const ci = idx.get(clueK);
  if (ci) {
    if (ci.letterWords.length > 0) fail('Ein Fragekästchen kann nicht auf einem Buchstabenfeld liegen', cand.clue);
    if (ci.clueWords.length >= 2) fail('Dieses Fragekästchen hat schon zwei Fragen', cand.clue);
    else if (ci.clueWords.length === 1 && !isSplitPair(ci.clueWords[0].start, cand.start)) {
      fail('Geteiltes Fragekästchen: die beiden Wörter müssen auf verschiedenen Seiten beginnen', cand.clue);
    }
  }

  // Buchstabenfelder
  const newCellKeys = new Set<string>();
  for (const c of cells) {
    const k = posKey(c);
    const info = idx.get(k);
    if (k === clueK || (info && info.clueWords.length > 0)) {
      fail('Das Wort läuft über ein Fragekästchen', c);
      continue;
    }
    if (info && info.letterWords.some((w) => w.dir === cand.dir)) {
      fail('Überlappt ein Wort in derselben Richtung', c);
      continue;
    }
    if (!info || info.letterWords.length === 0) newCellKeys.add(k);
  }

  // Wörter dürfen in ihrer Richtung nicht nahtlos an Buchstaben anschließen
  const isLetter = (k: string) => newCellKeys.has(k) || (idx.get(k)?.letterWords.length ?? 0) > 0;
  const st = DIR_STEP[cand.dir];
  if (cells.length > 0) {
    const first = cells[0];
    const last = cells[cells.length - 1];
    const before = { r: first.r - st.r, c: first.c - st.c };
    const after = { r: last.r + st.r, c: last.c + st.c };
    for (const n of [before, after]) {
      if (isLetter(posKey(n))) fail('Das Wort würde nahtlos an andere Buchstaben anschließen', n);
    }
  }
  for (const w of p.words) {
    if (w.id === cand.id) continue;
    const wc = wordCells(w);
    const s = DIR_STEP[w.dir];
    const b = { r: wc[0].r - s.r, c: wc[0].c - s.c };
    const a = { r: wc[wc.length - 1].r + s.r, c: wc[wc.length - 1].c + s.c };
    if (newCellKeys.has(posKey(b))) fail('Ein bestehendes Wort würde dadurch verlängert', b);
    if (newCellKeys.has(posKey(a))) {
      // am Ende verlängert: lösbar, indem das Wort mitwächst (siehe placeWithMerge)
      reason ??= `„${wordLetters(p, w).map((l) => l || '·').join('')}“ würde dadurch verlängert`;
      bad.push(a);
      extendIds.push(w.id);
    }
  }

  return { ok: bad.length === 0 && !reason, reason, badCells: bad, extendIds, otherFail };
}

export interface MergeResult {
  ok: boolean;
  reason?: string;
  badCells: Pos[];
  /** Rätsel mit verlängerten Nachbarwörtern (das neue Wort ist noch nicht drin) */
  puzzle: Puzzle;
  /** verlängerte Wörter: id, alte und neue Länge */
  extended: { id: string; from: number; to: number }[];
}

/**
 * Wie checkPlacement, aber wenn ein bestehendes Wort nur am Ende nahtlos verlängert
 * würde, wächst es automatisch mit (z. B. KO → KO·B), sofern das erlaubt ist.
 */
export function placeWithMerge(p: Puzzle, cand: WordShape, opts: { frameUnlocked?: boolean } = {}): MergeResult {
  // Wird ein bestehendes Wort geändert (Längen-Anfasser), zählt es während der Prüfung nicht mit
  let q: Puzzle = structuredClone(p);
  const selfIdx = cand.id ? q.words.findIndex((w) => w.id === cand.id) : -1;
  const self = selfIdx >= 0 ? q.words.splice(selfIdx, 1)[0] : undefined;
  const done = (): Puzzle => {
    if (self) q.words.splice(selfIdx, 0, self);
    return q;
  };
  const extended: { id: string; from: number; to: number }[] = [];
  const candKeys = new Set(wordCells(cand).map(posKey));
  for (let round = 0; round < 6; round++) {
    const r = checkPlacement(q, cand, opts);
    if (r.ok) return { ok: true, badCells: [], puzzle: done(), extended };
    if (r.otherFail || !r.extendIds?.length) return { ok: false, reason: r.reason, badCells: r.badCells, puzzle: p, extended: [] };
    const idx = buildIndex(q);
    const isLetter = (k: string) => candKeys.has(k) || (idx.get(k)?.letterWords.length ?? 0) > 0;
    for (const id of r.extendIds) {
      const w = q.words.find((x) => x.id === id)!;
      const st = DIR_STEP[w.dir];
      const last = wordCells(w)[w.length - 1];
      let add = 0;
      while (isLetter(key(last.r + st.r * (add + 1), last.c + st.c * (add + 1)))) add++;
      const ext = { ...w, length: w.length + add };
      const chk = checkPlacement(q, ext, opts);
      if (!chk.ok) {
        return { ok: false, reason: chk.reason ?? r.reason, badCells: r.badCells, puzzle: p, extended: [] };
      }
      const prev = extended.find((e) => e.id === id);
      if (prev) prev.to = ext.length;
      else extended.push({ id, from: w.length, to: ext.length });
      w.length = ext.length;
    }
  }
  return { ok: false, reason: 'Nicht möglich', badCells: [], puzzle: p, extended: [] };
}

/** Entfernt Buchstaben (und Lösungsfelder), die zu keinem Wort mehr gehören. */
export function pruneLetters(p: Puzzle): void {
  const covered = new Set<string>();
  for (const w of p.words) for (const c of wordCells(w)) covered.add(posKey(c));
  for (const k of Object.keys(p.letters)) {
    if (!covered.has(k) || !p.letters[k]) delete p.letters[k];
  }
  if (p.solution) p.solution.cells = p.solution.cells.map((c) => (c && covered.has(posKey(c)) ? c : null));
}

/** Anzahl Kästchen des Lösungsworts (= Länge des Wortes). */
export function solutionLength(s: Solution | undefined): number {
  return s?.target?.length ?? 0;
}

/** Felder der Lösungsreihe im Rätsel (Beschriftung + Kästchen), sonst leer. */
export function solutionRowCells(p: Puzzle): Pos[] {
  const s = p.solution;
  if (!s || s.display !== 'inline' || !s.inline) return [];
  const n = solutionLength(s);
  return Array.from({ length: n + 1 }, (_, i) => ({ r: s.inline!.r, c: s.inline!.c + i }));
}

/** Lösungsbuchstaben in Reihenfolge ('' = Feld fehlt oder leer). */
export function solutionLetters(p: Puzzle): string[] {
  const s = p.solution;
  if (!s) return [];
  return Array.from({ length: solutionLength(s) }, (_, i) => {
    const c = s.cells[i];
    return c ? getLetter(p, c) : '';
  });
}

export function removeWord(p: Puzzle, id: string): void {
  p.words = p.words.filter((w) => w.id !== id);
  pruneLetters(p);
}

export function setLetter(p: Puzzle, pos: Pos, ch: string): void {
  const k = posKey(pos);
  if (ch) p.letters[k] = ch;
  else delete p.letters[k];
}

/**
 * Geteiltes Fragekästchen: die beiden Wörter beginnen auf verschiedenen Seiten
 * (z. B. rechts daneben + darunter, oder darüber + rechts daneben in der untersten Zeile).
 */
export function isSplitPair(a: Side, b: Side): boolean {
  return a !== b;
}

/** Reihenfolge der Hälften: das Wort, das weiter oben beginnt, steht oben. */
const SIDE_RANK: Record<Side, number> = { above: 0, right: 1, left: 2, below: 3 };
const halfOrder = (w: Word) => SIDE_RANK[w.start];

/** Lesereihenfolge: Fragekästchen von oben links nach unten rechts, obere vor unterer Hälfte. */
export function sortedWords(p: Puzzle): Word[] {
  return [...p.words].sort(
    (a, b) => a.clue.r - b.clue.r || a.clue.c - b.clue.c || halfOrder(a) - halfOrder(b),
  );
}

/** Wörter eines Fragekästchens in Anzeige-Reihenfolge (oben: beginnt rechts, unten: beginnt darunter). */
export function wordsAtClue(p: Puzzle, pos: Pos): Word[] {
  return p.words
    .filter((w) => w.clue.r === pos.r && w.clue.c === pos.c)
    .sort((a, b) => halfOrder(a) - halfOrder(b));
}

/**
 * Tastatureingabe → Rätselbuchstaben.
 * Ä→AE, Ö→OE, Ü→UE, ß→SS; alles andere außer A–Z wird ignoriert.
 */
export function normalizeInput(s: string): string {
  return s
    .toUpperCase()
    .replace(/Ä/g, 'AE')
    .replace(/Ö/g, 'OE')
    .replace(/Ü/g, 'UE')
    .replace(/ß|ẞ/g, 'SS')
    .replace(/[^A-Z]/g, '');
}

export interface Bounds {
  minR: number;
  maxR: number;
  minC: number;
  maxC: number;
}

/** Umfasst nur die Felder der Wörter (null, wenn es keine gibt). */
export function wordBounds(p: Puzzle): Bounds | null {
  if (!p.words.length) return null;
  const b: Bounds = { minR: Infinity, minC: Infinity, maxR: -Infinity, maxC: -Infinity };
  for (const w of p.words) {
    for (const c of [w.clue, ...wordCells(w)]) {
      b.minR = Math.min(b.minR, c.r);
      b.maxR = Math.max(b.maxR, c.r);
      b.minC = Math.min(b.minC, c.c);
      b.maxC = Math.max(b.maxC, c.c);
    }
  }
  return b;
}

/** Umfasst Rahmen und alle Felder. */
export function contentBounds(p: Puzzle): Bounds {
  const b: Bounds = { minR: 0, minC: 0, maxR: p.frame.rows - 1, maxC: p.frame.cols - 1 };
  const blocked = (p.blocked ?? []).map((k) => {
    const [r, c] = k.split(',').map(Number);
    return { r, c };
  });
  for (const c of [...p.words.flatMap((w) => [w.clue, ...wordCells(w)]), ...blocked]) {
    b.minR = Math.min(b.minR, c.r);
    b.maxR = Math.max(b.maxR, c.r);
    b.minC = Math.min(b.minC, c.c);
    b.maxC = Math.max(b.maxC, c.c);
  }
  return b;
}

/** Grobe Prüfung beim Laden einer Datei. */
export function isPuzzle(x: unknown): x is Puzzle {
  const p = x as Puzzle;
  if (p && typeof p === 'object' && !('mode' in p)) (p as Puzzle).mode = 'free'; // ältere Dateien
  if (p && typeof p === 'object' && p.solution) migrateSolution(p);
  return (
    !!p &&
    p.version === 1 &&
    (p.mode === 'free' || p.mode === 'rect') &&
    typeof p.frame?.rows === 'number' &&
    typeof p.frame?.cols === 'number' &&
    Array.isArray(p.words) &&
    typeof p.letters === 'object' &&
    p.words.every((w) => typeof w.id === 'string' && isValidArrow(w.start, w.dir) && typeof w.length === 'number')
  );
}

/**
 * Ältere Dateien: Felder ohne (oder mit kürzerem) Lösungswort → Wort aus den Buchstaben der Felder bilden,
 * Feldliste auf die Wortlänge bringen.
 */
function migrateSolution(p: Puzzle): void {
  const s = p.solution as Solution & { target?: string };
  const cells = (Array.isArray(s.cells) ? s.cells : []) as (Pos | null)[];
  let t = typeof s.target === 'string' ? s.target : '';
  if (cells.length > t.length) {
    t += cells
      .slice(t.length)
      .map((c) => (c ? p.letters?.[posKey(c)] || '?' : '?'))
      .join('');
  }
  s.target = t;
  s.cells = Array.from({ length: t.length }, (_, i) => cells[i] ?? null);
}
