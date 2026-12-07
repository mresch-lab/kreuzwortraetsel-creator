/**
 * Seitenpanel „Fragen“: alle Wörter von oben links nach unten rechts, ohne Nummern.
 * Fragetext direkt bearbeitbar, Klick auf die Antwort springt ins Rätsel.
 */
import { sortedWords, wordLetters, type Puzzle, type Word } from '../core/model';
import { ISSUE_LABEL, wordIssues } from './layout';

export interface PanelHost {
  getPuzzle(): Puzzle;
  getSelectedId(): string | null;
  getValidate(): boolean;
  getOnlyIncomplete(): boolean;
  setOnlyIncomplete(v: boolean): void;
  /** Wort auswählen, hinscrollen, Cursor ins erste Feld */
  jumpToWord(id: string): void;
  /** Wird beim ersten Tastendruck einer Bearbeitung aufgerufen (für Rückgängig) */
  beginClueEdit(id: string): void;
  setClueText(id: string, text: string): void;
}

/** Kleines Symbol für die Pfeilvariante. */
export function arrowIcon(w: Pick<Word, 'start' | 'dir'>): string {
  const sq = (x: number, y: number) => `<rect x="${x}" y="${y}" width="6" height="6" rx="1" fill="currentColor"/>`;
  let body = '';
  const k = `${w.start}-${w.dir}`;
  switch (k) {
    case 'right-across':
      body = sq(1, 6) + `<path d="M8 9 H16"/>`;
      break;
    case 'below-down':
      body = sq(6, 1) + `<path d="M9 8 V16"/>`;
      break;
    case 'below-across':
      body = sq(1, 1) + `<path d="M4 8 V13 H16"/>`;
      break;
    case 'above-across':
      body = sq(1, 11) + `<path d="M4 10 V5 H16"/>`;
      break;
    case 'right-down':
      body = sq(1, 1) + `<path d="M8 4 H13 V16"/>`;
      break;
    case 'left-down':
      body = sq(11, 1) + `<path d="M10 4 H5 V16"/>`;
      break;
  }
  return `<svg class="arrow-ico" viewBox="0 0 18 18" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#mini-arrow)">${body}</svg>`;
}

export class Panel {
  private list: HTMLUListElement;
  private count: HTMLElement;
  private empty: HTMLElement;
  private filter: HTMLInputElement;
  private signature = '';

  constructor(
    private root: HTMLElement,
    private host: PanelHost,
  ) {
    this.list = root.querySelector('.clue-list')!;
    this.count = root.querySelector('.panel-count')!;
    this.empty = root.querySelector('.panel-empty')!;
    this.filter = root.querySelector('#only-incomplete')!;
    this.filter.addEventListener('change', () => this.host.setOnlyIncomplete(this.filter.checked));
  }

  update(): void {
    const p = this.host.getPuzzle();
    const validate = this.host.getValidate();
    const only = this.host.getOnlyIncomplete();
    this.filter.checked = only;
    const all = sortedWords(p);
    const withIssues = all.map((w) => ({ w, issues: wordIssues(p, w) }));
    const shown = only ? withIssues.filter((x) => x.issues.length) : withIssues;
    const open = withIssues.filter((x) => x.issues.length).length;

    this.count.textContent = all.length === 0 ? '' : `${all.length} ${all.length === 1 ? 'Wort' : 'Wörter'}${open ? ` · ${open} offen` : ''}`;
    this.empty.hidden = shown.length > 0;
    this.empty.textContent = all.length === 0
      ? 'Noch keine Wörter. Zieh im Raster von einem leeren Feld aus, um ein Wort anzulegen.'
      : 'Alles vollständig 🎉';

    // Liste nur neu aufbauen, wenn sich Wörter/Reihenfolge ändern – sonst nur aktualisieren,
    // damit ein Eingabefeld beim Tippen den Fokus behält.
    const sig = shown.map((x) => `${x.w.id}:${x.w.start}${x.w.dir}`).join('|');
    if (sig !== this.signature) {
      this.signature = sig;
      this.list.innerHTML = shown
        .map(
          ({ w }) => `<li class="clue-item" data-id="${w.id}">
            <div class="clue-row">${arrowIcon(w)}<button class="answer" title="Im Rätsel anzeigen"></button><span class="badges"></span></div>
            <textarea class="clue-input" rows="1" placeholder="Frage eingeben …" spellcheck="true"></textarea>
          </li>`,
        )
        .join('');
      this.list.querySelectorAll<HTMLLIElement>('.clue-item').forEach((li) => this.bindItem(li));
    }

    const selId = this.host.getSelectedId();
    for (const { w, issues } of shown) {
      const li = this.list.querySelector<HTMLLIElement>(`[data-id="${w.id}"]`);
      if (!li) continue;
      li.classList.toggle('selected', w.id === selId);
      const ans = li.querySelector<HTMLButtonElement>('.answer')!;
      const letters = wordLetters(p, w).map((l) => l || '·').join('');
      if (ans.textContent !== letters) ans.textContent = letters;
      const ta = li.querySelector<HTMLTextAreaElement>('.clue-input')!;
      if (document.activeElement !== ta && ta.value !== w.text) {
        ta.value = w.text;
        autoHeight(ta);
      }
      const badges = li.querySelector<HTMLElement>('.badges')!;
      const html = validate ? issues.map((i) => `<span class="badge">${ISSUE_LABEL[i]}</span>`).join('') : '';
      if (badges.innerHTML !== html) badges.innerHTML = html;
    }
  }

  /** Gewähltes Wort in der Liste sichtbar machen. */
  reveal(id: string | null): void {
    if (!id) return;
    const li = this.list.querySelector<HTMLElement>(`[data-id="${id}"]`);
    li?.scrollIntoView({ block: 'nearest' });
  }

  private bindItem(li: HTMLLIElement): void {
    const id = li.dataset.id!;
    const ta = li.querySelector<HTMLTextAreaElement>('.clue-input')!;
    let started = false;
    li.querySelector('.answer')!.addEventListener('click', () => this.host.jumpToWord(id));
    ta.addEventListener('focus', () => {
      started = false;
    });
    ta.addEventListener('input', () => {
      if (!started) {
        this.host.beginClueEdit(id);
        started = true;
      }
      this.host.setClueText(id, ta.value);
      autoHeight(ta);
    });
    ta.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Escape') {
        e.preventDefault();
        ta.blur();
      }
    });
  }
}

function autoHeight(ta: HTMLTextAreaElement): void {
  ta.style.height = 'auto';
  ta.style.height = `${ta.scrollHeight}px`;
}
