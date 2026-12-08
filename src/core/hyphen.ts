/**
 * Silbentrennung nach Liang (wie TeX/LibreOffice), zweistufig:
 * zuerst Wortfugen (Komposita), dann Silben innerhalb der Teile.
 */

class Patterns {
  private map = new Map<string, number[]>();
  private maxLen = 0;

  constructor(raw: string) {
    for (const pat of raw.split(' ')) {
      if (!pat) continue;
      const letters = pat.replace(/[0-9]/g, '');
      const digits: number[] = new Array(letters.length + 1).fill(0);
      let i = 0;
      for (const ch of pat) {
        if (ch >= '0' && ch <= '9') digits[i] = +ch;
        else i++;
      }
      this.map.set(letters, digits);
      this.maxLen = Math.max(this.maxLen, letters.length);
    }
  }

  /** Muster, das genau dieses Wort beschreibt (für die Wortfugen-Liste). */
  exact(word: string): number[] | undefined {
    return this.map.get(word);
  }

  /** Trennwerte zwischen den Buchstaben (Index i = vor Buchstabe i). */
  values(word: string): number[] {
    const w = `.${word}.`;
    const v: number[] = new Array(w.length + 1).fill(0);
    for (let i = 0; i < w.length; i++) {
      for (let j = i + 1; j <= Math.min(w.length, i + this.maxLen); j++) {
        const d = this.map.get(w.slice(i, j));
        if (d) for (let k = 0; k < d.length; k++) v[i + k] = Math.max(v[i + k], d[k]);
      }
    }
    // v[k+1] gehört zur Stelle vor Buchstabe k des Wortes
    return v.slice(1, word.length + 2);
  }
}

export class Hyphenator {
  private compound: Patterns;
  private syllable: Patterns;
  private cache = new Map<string, string[]>();

  constructor(data: { compound: string; syllable: string }, private minLeft = 2, private minRight = 2) {
    this.compound = new Patterns(data.compound);
    this.syllable = new Patterns(data.syllable);
  }

  /** Wort in Silben zerlegen, z. B. „Sanitäreinrichtung“ → [Sa, ni, tär, ein, rich, tung]. */
  split(word: string): string[] {
    let r = this.cache.get(word);
    if (r) return r;
    const lower = word.toLowerCase();
    const parts: [number, number][] = [];
    // Stufe 1: Wortfugen. Genauer Treffer in der Fugenliste gilt immer; sonst nur Fugen,
    // die beidseits mind. 4 Buchstaben lassen (sonst trennt z. B. „ur1opa“ aus Ur-opa auch „Eur-opa“)
    const exact = this.compound.exact(lower);
    const cv = exact ?? this.compound.values(lower);
    const minPart = exact ? 2 : 4;
    let start = 0;
    for (let k = minPart; k <= lower.length - minPart; k++) {
      if ((cv[k] ?? 0) % 2 === 1 && k - start >= minPart) {
        parts.push([start, k]);
        start = k;
      }
    }
    parts.push([start, lower.length]);
    // Stufe 2: Silben je Teil
    const cuts = new Set<number>();
    for (const [a, b] of parts) {
      if (a > 0) cuts.add(a);
      const sub = lower.slice(a, b);
      const sv = this.syllable.values(sub);
      for (let k = this.minLeft; k <= sub.length - this.minRight; k++) if (sv[k] % 2 === 1) cuts.add(a + k);
    }
    const sorted = [...cuts].filter((k) => k >= this.minLeft && k <= word.length - this.minRight).sort((x, y) => x - y);
    r = [];
    let p = 0;
    for (const k of sorted) {
      r.push(word.slice(p, k));
      p = k;
    }
    r.push(word.slice(p));
    if (this.cache.size > 20000) this.cache.clear();
    this.cache.set(word, r);
    return r;
  }
}
