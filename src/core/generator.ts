/**
 * Generator: aus einer Liste „Antwort + Frage“ automatisch ein freies Schwedenrätsel bauen.
 *
 * Vorgehen (viele Durchläufe, der beste gewinnt):
 *  1. Wörter grob nach Länge sortieren (lange zuerst), mit etwas Zufall.
 *  2. Erstes Wort in die Mitte, jedes weitere dort, wo es am meisten bestehende Buchstaben kreuzt.
 *     Die Frage steht immer direkt vor dem Wort (gerade Pfeile); ein Fragekästchen darf zwei Fragen haben.
 *  3. Wörter berühren sich nie seitlich (sonst entstünden Buchstabenreihen ohne Frage).
 *  4. Was sich nirgends anschließen lässt, kommt am Ende frei darunter.
 * Bewertung: verbundene Wörter > Kreuzungen > kompakte, eher quadratische Fläche.
 */
import { key, newPuzzle, normalizeInput, uid, type Dir, type Puzzle, type Side, type Word } from './model';

export interface GenInput {
  answer: string; // wie eingegeben (z. B. „Ärger“)
  clue: string;
}

export interface GenResult {
  puzzle: Puzzle;
  connected: number;
  loose: string[];
  crossings: number;
  trials: number;
}

interface Cell {
  ch?: string;
  across?: boolean;
  down?: boolean;
  clueSides?: Side[];
  /** Feld direkt nach einem Wortende – darf kein Buchstabe werden */
  endBlock?: boolean;
}

interface Placed {
  idx: number;
  r: number; // Startfeld des Wortes
  c: number;
  dir: Dir;
}

interface Item {
  idx: number;
  letters: string;
}

const STEP: Record<Dir, [number, number]> = { across: [0, 1], down: [1, 0] };
const SIDE: Record<Dir, Side> = { across: 'right', down: 'below' };

class Grid {
  cells = new Map<string, Cell>();
  placed: Placed[] = [];
  /** Indizes der Wörter, die nirgends angeschlossen werden konnten */
  loose: number[] = [];
  crossings = 0;
  minR = Infinity;
  maxR = -Infinity;
  minC = Infinity;
  maxC = -Infinity;

  get(r: number, c: number): Cell | undefined {
    return this.cells.get(key(r, c));
  }

  private cell(r: number, c: number): Cell {
    const k = key(r, c);
    let x = this.cells.get(k);
    if (!x) this.cells.set(k, (x = {}));
    this.minR = Math.min(this.minR, r);
    this.maxR = Math.max(this.maxR, r);
    this.minC = Math.min(this.minC, c);
    this.maxC = Math.max(this.maxC, c);
    return x;
  }

  /** Anzahl Kreuzungen, oder -1 wenn das Wort hier nicht hinpasst. */
  check(word: string, r: number, c: number, dir: Dir): { cross: number; splitClue: boolean } | null {
    const [dr, dc] = STEP[dir];
    const [pr, pc] = [dc, dr]; // quer zur Laufrichtung
    // Fragekästchen direkt davor
    const cl = this.get(r - dr, c - dc);
    if (cl?.ch) return null;
    if (cl?.clueSides && (cl.clueSides.length >= 2 || cl.clueSides.includes(SIDE[dir]))) return null;
    let cross = 0;
    for (let i = 0; i < word.length; i++) {
      const rr = r + dr * i;
      const cc = c + dc * i;
      const x = this.get(rr, cc);
      if (x?.clueSides) return null;
      if (x?.ch) {
        if (x.ch !== word[i] || x[dir]) return null;
        cross++;
        continue;
      }
      if (x?.endBlock) return null;
      // keine seitlichen Berührungen bei neuen Buchstaben
      for (const s of [-1, 1]) {
        if (this.get(rr + pr * s, cc + pc * s)?.ch) return null;
      }
    }
    // Feld nach dem Wortende darf kein Buchstabe sein
    if (this.get(r + dr * word.length, c + dc * word.length)?.ch) return null;
    return { cross, splitClue: !!cl?.clueSides?.length };
  }

  place(idx: number, word: string, r: number, c: number, dir: Dir, cross: number): void {
    const [dr, dc] = STEP[dir];
    const cl = this.cell(r - dr, c - dc);
    (cl.clueSides ??= []).push(SIDE[dir]);
    for (let i = 0; i < word.length; i++) {
      const x = this.cell(r + dr * i, c + dc * i);
      x.ch = word[i];
      x[dir] = true;
    }
    const after = this.get(r + dr * word.length, c + dc * word.length);
    if (!after?.clueSides) this.cell(r + dr * word.length, c + dc * word.length).endBlock = true;
    this.placed.push({ idx, r, c, dir });
    this.crossings += cross;
  }

  /** Fläche, wenn das Wort samt Fragekästchen dazukäme. */
  areaWith(word: string, r: number, c: number, dir: Dir): { area: number; ratio: number } {
    const [dr, dc] = STEP[dir];
    const r0 = Math.min(this.minR, r - dr);
    const c0 = Math.min(this.minC, c - dc);
    const r1 = Math.max(this.maxR, r + dr * (word.length - 1));
    const c1 = Math.max(this.maxC, c + dc * (word.length - 1));
    const h = r1 - r0 + 1;
    const w = c1 - c0 + 1;
    return { area: h * w, ratio: Math.max(h / w, w / h) };
  }
}

/** Ein Durchlauf mit gegebener Reihenfolge. */
function attempt(items: Item[], rand: () => number): Grid {
  const g = new Grid();
  const [first, ...rest] = items;
  g.place(first.idx, first.letters, 0, 1, rand() < 0.5 ? 'across' : 'down', 0);
  let pending = rest;
  let progress = true;
  while (progress && pending.length) {
    progress = false;
    const next: Item[] = [];
    for (const it of pending) {
      let best: { r: number; c: number; dir: Dir; cross: number; score: number } | null = null;
      // Kandidaten: jeder vorhandene Buchstabe, der im Wort vorkommt
      for (const [k, cell] of g.cells) {
        if (!cell.ch) continue;
        const [r, c] = k.split(',').map(Number);
        for (let i = 0; i < it.letters.length; i++) {
          if (it.letters[i] !== cell.ch) continue;
          for (const dir of ['across', 'down'] as Dir[]) {
            if (cell[dir]) continue;
            const [dr, dc] = STEP[dir];
            const sr = r - dr * i;
            const sc = c - dc * i;
            const res = g.check(it.letters, sr, sc, dir);
            if (!res || res.cross === 0) continue;
            const { area, ratio } = g.areaWith(it.letters, sr, sc, dir);
            const score = res.cross * 12 + (res.splitClue ? 4 : 0) - area * 0.08 - ratio * 3 + rand() * 4;
            if (!best || score > best.score) best = { r: sr, c: sc, dir, cross: res.cross, score };
          }
        }
      }
      if (best) {
        g.place(it.idx, it.letters, best.r, best.c, best.dir, best.cross);
        progress = true;
      } else next.push(it);
    }
    pending = next;
  }
  // Rest frei darunter, jeweils mit einer Leerzeile Abstand
  for (const it of pending) {
    const r = g.maxR + 2;
    g.place(it.idx, it.letters, r, g.minC + 1, 'across', 0);
    g.loose.push(it.idx);
  }
  return g;
}

function score(g: Grid, total: number): number {
  const loose = g.loose.length;
  const h = g.maxR - g.minR + 1;
  const w = g.maxC - g.minC + 1;
  return (total - loose) * 1000 + g.crossings * 25 - h * w * 0.6 - Math.max(h / w, w / h) * 15;
}

/**
 * Bestes Rätsel innerhalb des Zeitbudgets (Millisekunden).
 * Ungültige Einträge (Antwort mit weniger als 2 Buchstaben) werden übergangen.
 */
export function generate(inputs: GenInput[], budgetMs = 1500): GenResult | null {
  const items: (Item & { len: number })[] = inputs
    .map((inp, idx) => ({ idx, letters: normalizeInput(inp.answer), len: 0 }))
    .filter((x) => x.letters.length >= 2)
    .map((x) => ({ ...x, len: x.letters.length }));
  if (!items.length) return null;
  const start = performance.now();
  let best: Grid | null = null;
  let bestScore = -Infinity;
  let trials = 0;
  const rand = Math.random;
  while (trials < 8 || (performance.now() - start < budgetMs && trials < 3000)) {
    // lange Wörter zuerst, mit Zufall bei ähnlicher Länge
    const order = [...items].sort((a, b) => b.len + rand() * 4 - (a.len + rand() * 4));
    const g = attempt(order, rand);
    const s = score(g, items.length);
    if (s > bestScore) {
      bestScore = s;
      best = g;
    }
    trials++;
  }
  return toPuzzle(best!, inputs, trials);
}

function toPuzzle(g: Grid, inputs: GenInput[], trials: number): GenResult {
  const p = newPuzzle(g.maxR - g.minR + 1, g.maxC - g.minC + 1, 'free');
  const dr0 = -g.minR;
  const dc0 = -g.minC;
  for (const pl of g.placed) {
    const letters = normalizeInput(inputs[pl.idx].answer);
    const [dr, dc] = STEP[pl.dir];
    const w: Word = {
      id: uid(),
      clue: { r: pl.r - dr + dr0, c: pl.c - dc + dc0 },
      start: SIDE[pl.dir],
      dir: pl.dir,
      length: letters.length,
      text: inputs[pl.idx].clue.trim(),
    };
    p.words.push(w);
    for (let i = 0; i < letters.length; i++) p.letters[key(pl.r + dr * i + dr0, pl.c + dc * i + dc0)] = letters[i];
  }
  const looseIdx = g.loose;
  return {
    puzzle: p,
    connected: g.placed.length - looseIdx.length,
    loose: looseIdx.map((i) => inputs[i].answer),
    crossings: g.crossings,
    trials,
  };
}

/**
 * Eingabeliste lesen: eine Zeile pro Wort, „Antwort = Frage“ bzw. „Frage = Antwort“ (answerFirst),
 * auch ; : Tab oder – als Trenner. Hat nur eine Seite keine Leerzeichen, ist das die Antwort.
 */
export function parseList(text: string, answerFirst = true): { items: GenInput[]; errors: number[] } {
  const items: GenInput[] = [];
  const errors: number[] = [];
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    // Trenner nach Vorrang: = vor Tab vor ; vor – vor : (Doppelpunkt kommt auch in Fragen vor: „österr.: Quark“)
    let m: RegExpExecArray | null = null;
    for (const sep of [/=/, /\t/, /;/, /\s[–-]\s/, /:(?!\s*\S+\s*[=;\t])/]) {
      m = new RegExp(`^(.*?)\\s*(?:${sep.source})\\s*(.*)$`).exec(line);
      if (m && m[1].trim() && m[2].trim()) break;
      m = null;
    }
    if (!m) {
      errors.push(i + 1);
      return;
    }
    let [a, b] = [m[1].trim(), m[2].trim()];
    if (!answerFirst) [a, b] = [b, a];
    // Antwort hat keine Leerzeichen – steht sie offensichtlich auf der anderen Seite, tauschen
    if (/\s/.test(a) && !/\s/.test(b)) [a, b] = [b, a];
    if (normalizeInput(a).length < 2) {
      errors.push(i + 1);
      return;
    }
    items.push({ answer: a, clue: b });
  });
  return { items, errors };
}
