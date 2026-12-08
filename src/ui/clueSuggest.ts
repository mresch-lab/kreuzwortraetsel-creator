/**
 * Fragevorschläge: eigene frühere Fragen, Kategorie (Stadt, Vorname …) und Synonyme aus OpenThesaurus.
 */

// ---- Stellschrauben ----
const MAX_OWN = 8; // gemerkte eigene Fragen pro Lösungswort
const STORE_KEY = 'kwr.clues.v1';

/** Vorschläge je Kategorie aus der Wortliste (siehe core/dictionary.ts) */
const CATEGORY_CLUES: Record<string, string[]> = {
  Vorname: ['Vorname'],
  Nachname: ['Familienname'],
  Stadt: ['Stadt', 'Stadt in …'],
  Gewässer: ['Fluss', 'Gewässer'],
  Land: ['Staat', 'Land'],
  Gebiet: ['Region', 'Landschaft'],
  Gebirge: ['Gebirge'],
  Gestalt: ['Gestalt', 'Figur'],
  Marke: ['Marke', 'Firma'],
  'Abk.': ['Abk.: …'],
  Ort: ['Ort', 'Ort in …'],
};

export interface ClueSuggestion {
  text: string;
  kind: 'own' | 'cat' | 'syn';
}

declare global {
  interface Window {
    KWR_SYNONYMS?: string;
  }
}

export class ClueSuggestions {
  private syn: Map<string, string[]> | null = null;
  private loading = false;
  private own: Record<string, string[]>;

  constructor(private onReady: () => void) {
    try {
      this.own = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}');
    } catch {
      this.own = {};
    }
  }

  private load(): void {
    if (this.syn || this.loading) return;
    const parse = () => {
      this.syn = new Map();
      for (const line of (window.KWR_SYNONYMS ?? '').split('\n')) {
        const [k, v] = line.split('\t');
        if (k && v) this.syn.set(k, v.split('|'));
      }
      this.onReady();
    };
    if (window.KWR_SYNONYMS) return parse();
    this.loading = true;
    const s = document.createElement('script');
    s.src = 'data/synonyme.js';
    s.onload = () => {
      this.loading = false;
      parse();
    };
    s.onerror = () => (this.loading = false);
    document.head.appendChild(s);
  }

  /** Vorschläge für ein (vollständiges) Lösungswort in Rätselform, z. B. „AERGER“. */
  get(answer: string, category: string | undefined, current: string): ClueSuggestion[] {
    this.load();
    const out: ClueSuggestion[] = [];
    const seen = new Set<string>([current.trim().toLowerCase()]);
    const add = (text: string, kind: ClueSuggestion['kind']) => {
      const k = text.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ text, kind });
      }
    };
    for (const t of this.own[answer] ?? []) add(t, 'own');
    for (const t of (category && CATEGORY_CLUES[category]) || []) add(t, 'cat');
    for (const t of this.syn?.get(answer) ?? []) add(t, 'syn');
    return out;
  }

  get ready(): boolean {
    return !!this.syn;
  }

  /** Eigene Fragen merken (aus fertigen Wörtern des Rätsels). */
  remember(pairs: [string, string][]): void {
    let changed = false;
    for (const [answer, text] of pairs) {
      const t = text.replace(/\|/g, '').replace(/\s+/g, ' ').trim();
      if (!t || answer.length < 2) continue;
      const list = this.own[answer] ?? [];
      if (list[0] === t) continue;
      this.own[answer] = [t, ...list.filter((x) => x !== t)].slice(0, MAX_OWN);
      changed = true;
    }
    if (changed) {
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(this.own));
      } catch {
        /* Speicher voll – nicht schlimm */
      }
    }
  }
}
