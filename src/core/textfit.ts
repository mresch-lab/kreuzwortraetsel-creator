/**
 * Setzt einen Fragetext in ein Fragekästchen: Zeilenumbruch, Trennung,
 * automatische Verkleinerung bis zu einer Mindestgröße.
 *
 * Trennstellen:
 *  - „|“ im Text = mögliche Trennstelle (wird bei Bedarf als „-“ angezeigt, sonst unsichtbar)
 *  - nach einem echten „-“ darf ebenfalls umgebrochen werden
 *  - „\n“ = fester Zeilenumbruch
 * Erst wenn gar nichts mehr passt, wird mitten im Wort getrennt.
 */

export type Measure = (text: string, size: number) => number;

export interface FitOptions {
  maxSize: number;
  minSize: number;
  step: number;
  lineHeight: number;
}

export interface FitResult {
  lines: string[];
  size: number;
  /** Text passt auch in Mindestgröße nicht vollständig hinein */
  overflow: boolean;
}

export const DEFAULT_FIT: FitOptions = { maxSize: 9, minSize: 5.5, step: 0.25, lineHeight: 1.08 };

interface Segment {
  text: string;
  /** true = nach diesem Segment ist eine weiche Trennstelle (Bindestrich nötig) */
  soft: boolean;
}

function segments(word: string): Segment[] {
  const out: Segment[] = [];
  let cur = '';
  for (const ch of word) {
    if (ch === '|') {
      if (cur) out.push({ text: cur, soft: true });
      cur = '';
    } else if (ch === '-') {
      out.push({ text: cur + '-', soft: false });
      cur = '';
    } else cur += ch;
  }
  if (cur) out.push({ text: cur, soft: false });
  // letztes Segment hat keine Trennstelle mehr
  if (out.length) out[out.length - 1] = { ...out[out.length - 1], soft: false };
  return out;
}

const join = (segs: Segment[]) => segs.map((s) => s.text).join('');

/** Entfernt die Trennzeichen für die Anzeige ohne Umbruch. */
export function plainText(raw: string): string {
  return raw.replace(/\|/g, '');
}

function layout(raw: string, width: number, size: number, measure: Measure): { lines: string[]; forced: boolean } {
  const lines: string[] = [];
  let forced = false;
  const fits = (t: string) => measure(t, size) <= width + 0.01;

  for (const para of raw.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = '';
    for (const word of words) {
      let segs = segments(word);
      const whole = join(segs);
      const candidate = line ? `${line} ${whole}` : whole;
      if (fits(candidate)) {
        line = candidate;
        continue;
      }
      // Versuch: Wortanfang noch in die aktuelle Zeile (an einer Trennstelle)
      if (line) {
        let placed = false;
        for (let k = segs.length - 1; k >= 1; k--) {
          const head = join(segs.slice(0, k)) + (segs[k - 1].soft ? '-' : '');
          if (fits(`${line} ${head}`)) {
            lines.push(`${line} ${head}`);
            segs = segs.slice(k);
            placed = true;
            break;
          }
        }
        if (!placed) lines.push(line);
        line = '';
      }
      // Rest des Wortes auf neue Zeile(n)
      while (segs.length) {
        const rest = join(segs);
        if (fits(rest)) {
          line = rest;
          segs = [];
          break;
        }
        let k = segs.length - 1;
        for (; k >= 1; k--) {
          const head = join(segs.slice(0, k)) + (segs[k - 1].soft ? '-' : '');
          if (fits(head)) break;
        }
        if (k >= 1) {
          lines.push(join(segs.slice(0, k)) + (segs[k - 1].soft ? '-' : ''));
          segs = segs.slice(k);
        } else {
          // Notfall: mitten im Wort trennen
          forced = true;
          const chars = [...rest];
          if (chars.length <= 1) {
            lines.push(rest);
            segs = [];
            break;
          }
          let n = chars.length - 1;
          while (n > 1 && !fits(chars.slice(0, n).join('') + '-')) n--;
          lines.push(chars.slice(0, n).join('') + '-');
          segs = [{ text: chars.slice(n).join(''), soft: false }];
        }
      }
    }
    lines.push(line);
  }
  // Leerzeilen am Ende entfernen
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return { lines, forced };
}

export function fitText(raw: string, width: number, height: number, measure: Measure, opts: FitOptions = DEFAULT_FIT): FitResult {
  if (!raw.trim()) return { lines: [], size: opts.maxSize, overflow: false };
  for (let size = opts.maxSize; size >= opts.minSize - 1e-9; size -= opts.step) {
    const { lines, forced } = layout(raw, width, size, measure);
    if (!forced && lines.length * size * opts.lineHeight <= height + 0.01) {
      return { lines, size, overflow: false };
    }
  }
  const size = opts.minSize;
  const { lines } = layout(raw, width, size, measure);
  return { lines, size, overflow: lines.length * size * opts.lineHeight > height + 0.01 };
}
