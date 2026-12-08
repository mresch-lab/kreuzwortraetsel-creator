/**
 * Wörterbuch: Mustersuche („?A??E“) über eine nach Häufigkeit sortierte Wortliste.
 * Kein DOM-Code – das Laden der Datei erledigt die Oberfläche.
 */
import { normalizeInput } from './model';

export interface Entry {
  /** Anzeige mit Umlauten, z. B. „ÄRGER“ */
  display: string;
  /** Rätselform, z. B. „AERGER“ */
  letters: string;
  /** 0 = häufigstes Wort */
  rank: number;
  /** Kategorie bei Eigennamen/Abkürzungen, z. B. „Stadt“ */
  category?: string;
}

/** Kürzel aus data/woerter.js (siehe scripts/build-wordlist.py) */
export const CATEGORY_LABEL: Record<string, string> = {
  S: 'Stadt',
  F: 'Gewässer',
  V: 'Vorname',
  N: 'Nachname',
  G: 'Gebiet',
  L: 'Land',
  B: 'Gebirge',
  P: 'Gestalt',
  M: 'Marke',
  A: 'Abk.',
  O: 'Ort',
};

export class Dictionary {
  private byLength = new Map<number, Entry[]>();
  readonly size: number;

  constructor(raw: string) {
    const words = raw.split('\n');
    words.forEach((line, rank) => {
      const [w, k] = line.split('|');
      const letters = normalizeInput(w);
      if (letters.length < 2) return;
      let list = this.byLength.get(letters.length);
      if (!list) this.byLength.set(letters.length, (list = []));
      list.push({ display: w.toUpperCase(), letters, rank, category: k ? (CATEGORY_LABEL[k] ?? undefined) : undefined });
    });
    this.size = words.length;
  }

  /**
   * Passende Wörter für ein Muster (ein Eintrag pro Feld, '' = unbekannt),
   * häufigste zuerst. `exclude` = Rätselformen, die schon im Rätsel stehen.
   */
  match(pattern: string[], limit = 200, exclude?: Set<string>): { items: Entry[]; total: number } {
    const list = this.byLength.get(pattern.length) ?? [];
    const fixed: [number, string][] = [];
    pattern.forEach((ch, i) => ch && fixed.push([i, ch]));
    const items: Entry[] = [];
    let total = 0;
    for (const e of list) {
      let ok = true;
      for (const [i, ch] of fixed) {
        if (e.letters[i] !== ch) {
          ok = false;
          break;
        }
      }
      if (!ok || exclude?.has(e.letters)) continue;
      total++;
      if (items.length < limit) items.push(e);
    }
    return { items, total };
  }

  /** Eintrag zu einer Rätselform (häufigster), z. B. für die Kategorie. */
  lookup(letters: string): Entry | undefined {
    return this.byLength.get(letters.length)?.find((e) => e.letters === letters);
  }

  /** Gibt es mindestens ein Wort für das Muster? (schnell, für Längen-Vorschläge) */
  has(pattern: string[], exclude?: Set<string>): number {
    return this.match(pattern, 0, exclude).total;
  }
}
