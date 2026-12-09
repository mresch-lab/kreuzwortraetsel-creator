/**
 * Vorschlagsleiste: passende Wörter für das gerade bearbeitete Wort.
 * Lädt das Wörterbuch (data/woerter.js) erst, wenn es gebraucht wird.
 */
import { Dictionary, type Entry } from '../core/dictionary';

// ---- Stellschrauben ----
const VISIBLE = 9; // so viele Vorschläge sichtbar (Tasten 1–9)
const MORE = 40; // nach „mehr …“

export interface SuggestState {
  wordId: string;
  pattern: string[];
  /** Bildschirmposition relativ zur Zeichenfläche */
  x: number;
  y: number;
  /** keine Buchstaben bekannt → nur Knopf „Vorschläge zeigen“ */
  collapsed: boolean;
  /** Zifferntasten wählen aus (nicht während man die Frage tippt) */
  keys: boolean;
  exclude: Set<string>;
  /** andere mögliche Längen mit Trefferzahl */
  alts: { len: number; count: number }[];
}

export interface SuggestHost {
  pick(e: Entry): void;
  hover(e: Entry | null): void;
  expand(): void;
  setLength(len: number): void;
  /** Wörterbuch ist geladen → neu zeichnen */
  dictionaryReady(): void;
}

declare global {
  interface Window {
    KWR_WORDS?: string;
  }
}

export class SuggestBar {
  dict: Dictionary | null = null;
  private loading = false;
  private key = '';
  private items: Entry[] = [];
  private showMore = false;
  private moreFor = '';
  private lastWordId = '';

  constructor(
    private el: HTMLElement,
    private host: SuggestHost,
  ) {
    // Klicks in der Leiste sollen kein Eingabefeld verlassen
    el.addEventListener('pointerdown', (e) => e.preventDefault());
    el.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!t) return;
      const act = t.dataset.act!;
      if (act === 'pick') host.pick(this.items[+t.dataset.i!]);
      else if (act === 'expand') host.expand();
      else if (act === 'more') {
        this.showMore = true;
        this.moreFor = this.lastWordId;
        this.key = '';
        host.dictionaryReady();
      } else if (act === 'len') host.setLength(+t.dataset.len!);
    });
    el.addEventListener('mouseover', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-act="pick"]');
      host.hover(t ? this.items[+t.dataset.i!] : null);
    });
    el.addEventListener('mouseleave', () => host.hover(null));
  }

  /** Wörterbuch nachladen (per <script>, funktioniert auch ohne Server). */
  ensureLoaded(): void {
    if (this.dict || this.loading) return;
    if (window.KWR_WORDS) {
      this.dict = new Dictionary(window.KWR_WORDS);
      return;
    }
    this.loading = true;
    const s = document.createElement('script');
    s.src = 'data/woerter.js';
    s.onload = () => {
      this.loading = false;
      if (window.KWR_WORDS) this.dict = new Dictionary(window.KWR_WORDS);
      this.key = '';
      this.host.dictionaryReady();
    };
    s.onerror = () => {
      this.loading = false;
      this.el.innerHTML = '<div class="sug-note">Wörterbuch konnte nicht geladen werden</div>';
    };
    document.head.appendChild(s);
  }

  /** Eintrag für Zifferntaste 1–9 (oder null). */
  itemForKey(n: number): Entry | null {
    return this.el.hidden ? null : (this.items[n - 1] ?? null);
  }

  update(st: SuggestState | null): void {
    if (!st) {
      this.el.hidden = true;
      this.key = '';
      this.items = [];
      return;
    }
    this.el.hidden = false;
    this.lastWordId = st.wordId;
    this.el.style.left = `${st.x}px`;
    this.el.style.top = `${st.y}px`;
    const key = `${st.wordId}|${st.pattern.join(',')}|${st.collapsed}|${!!this.dict}|${st.alts.map((a) => a.len).join(',')}|${this.showMore}|${st.keys}`;
    if (key === this.key) return;
    // anderes Wort → wieder kurze Liste (eigene Merkvariable, weil key beim Klick auf „mehr“ geleert wird)
    if (st.wordId !== this.moreFor) this.showMore = false;
    this.key = key;

    if (st.collapsed) {
      this.items = [];
      this.el.innerHTML = '<button class="sug-chip" data-act="expand" tabindex="-1">Vorschläge zeigen</button>';
      return;
    }
    if (!this.dict) {
      this.ensureLoaded();
      this.items = [];
      this.el.innerHTML = '<div class="sug-note">Wörterbuch wird geladen …</div>';
      return;
    }
    const { items, total } = this.dict.match(st.pattern, this.showMore ? MORE : VISIBLE, st.exclude);
    this.items = items;
    const list = items
      .map(
        (e, i) =>
          `<li><button data-act="pick" data-i="${i}" tabindex="-1">${i < 9 && st.keys ? `<kbd>${i + 1}</kbd>` : '<kbd class="empty"></kbd>'}<span>${highlight(e, st.pattern)}</span>${e.category ? `<em>${e.category}</em>` : ''}</button></li>`,
      )
      .join('');
    const more = !this.showMore && total > items.length ? `<button class="sug-more" data-act="more" tabindex="-1">mehr …</button>` : '';
    const alts = st.alts.length
      ? `<div class="sug-alt">Auch mit ${st.alts.map((a) => `<button data-act="len" data-len="${a.len}" tabindex="-1" title="${a.count} Treffer">${a.len}</button>`).join(' · ')} Buchstaben</div>`
      : '';
    this.el.innerHTML = `
      <div class="sug-head"><span>Vorschläge</span><span class="sug-count">${total.toLocaleString('de-AT')}</span></div>
      ${items.length ? `<ol class="sug-list">${list}</ol>${more}` : '<div class="sug-note">Keine passenden Wörter</div>'}
      ${alts}`;
  }
}

/** Bekannte Buchstaben im Vorschlag dezent hervorheben. */
function highlight(e: Entry, pattern: string[]): string {
  // Anzeige mit Umlauten passt nicht 1:1 auf die Felder – dann ohne Hervorhebung
  if (e.display.length !== pattern.length) return e.display;
  return [...e.display].map((ch, i) => (pattern[i] ? `<b>${ch}</b>` : ch)).join('');
}
