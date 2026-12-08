/**
 * Reiter „Lösungswort“ im Seitenpanel.
 */
import { getLetter, normalizeInput, solutionLength, solutionLetters, type Pos, type Puzzle, type Solution } from '../core/model';
import { SOL_COLORS } from './layout';

export interface SolutionHost {
  getPuzzle(): Puzzle;
  /** Änderung am Lösungswort (mit Rückgängig) */
  updateSolution(fn: (s: Solution) => void, record?: boolean): void;
  enableSolution(on: boolean): void;
  isPicking(): boolean;
  setPicking(on: boolean): void;
  jumpToCell(pos: Pos): void;
  /** nächster gesuchter Buchstabe (aus dem vorgegebenen Lösungswort) */
  nextNeeded(): { index: number; letter: string; candidates: number } | null;
}

export class SolutionPanel {
  private q = <T extends Element>(sel: string) => this.root.querySelector<T>(sel)!;
  private textStarted = { target: false, label: false };

  constructor(
    private root: HTMLElement,
    private host: SolutionHost,
  ) {
    // Reiter umschalten
    root.querySelectorAll<HTMLButtonElement>('.ptab').forEach((b) =>
      b.addEventListener('click', () => this.showTab(b.dataset.tab!)),
    );
    this.q<HTMLInputElement>('#sol-enabled').addEventListener('change', (e) =>
      host.enableSolution((e.target as HTMLInputElement).checked),
    );
    const target = this.q<HTMLInputElement>('#sol-target');
    target.addEventListener('focus', () => (this.textStarted.target = false));
    target.addEventListener('input', () => {
      host.updateSolution((s) => {
        const t = normalizeInput(target.value);
        s.target = t || undefined;
      }, !this.textStarted.target);
      this.textStarted.target = true;
    });
    const label = this.q<HTMLInputElement>('#sol-label');
    label.addEventListener('focus', () => (this.textStarted.label = false));
    label.addEventListener('input', () => {
      host.updateSolution((s) => (s.label = label.value), !this.textStarted.label);
      this.textStarted.label = true;
    });
    for (const el of [target, label]) {
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === 'Escape') el.blur();
      });
    }
    this.q('#sol-pick').addEventListener('click', () => host.setPicking(!host.isPicking()));
    root.querySelectorAll<HTMLInputElement>('input[name="sol-display"]').forEach((r) =>
      r.addEventListener('change', () => host.updateSolution((s) => (s.display = r.value as Solution['display']))),
    );
    const colors = this.q<HTMLElement>('#sol-colors');
    colors.innerHTML = SOL_COLORS.map(
      (c, i) =>
        `<button data-i="${i}" title="${c.name}" class="${c.value ? '' : 'none'}" style="${c.value ? `background:${c.value}` : ''}"></button>`,
    ).join('');
    colors.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (b) host.updateSolution((s) => (s.color = SOL_COLORS[+b.dataset.i!].value));
    });
    this.q('#sol-list').addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const li = t.closest<HTMLLIElement>('li');
      if (!li) return;
      const i = +li.dataset.i!;
      const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
      if (act === 'up' || act === 'down') {
        const j = act === 'up' ? i - 1 : i + 1;
        host.updateSolution((s) => {
          if (j < 0 || j >= s.cells.length) return;
          [s.cells[i], s.cells[j]] = [s.cells[j], s.cells[i]];
        });
      } else if (act === 'remove') {
        host.updateSolution((s) => s.cells.splice(i, 1));
      } else {
        const c = host.getPuzzle().solution?.cells[i];
        if (c) host.jumpToCell(c);
      }
    });
  }

  showTab(tab: string): void {
    this.root.querySelectorAll<HTMLButtonElement>('.ptab').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    this.q<HTMLElement>('.tab-clues').hidden = tab !== 'clues';
    this.q<HTMLElement>('.tab-solution').hidden = tab !== 'solution';
  }

  update(): void {
    const p = this.host.getPuzzle();
    const s = p.solution;
    this.q<HTMLInputElement>('#sol-enabled').checked = !!s;
    this.q<HTMLElement>('.sol-body').hidden = !s;
    if (!s) return;
    const target = this.q<HTMLInputElement>('#sol-target');
    if (document.activeElement !== target && normalizeInput(target.value) !== (s.target ?? '')) target.value = s.target ?? '';
    const label = this.q<HTMLInputElement>('#sol-label');
    if (document.activeElement !== label && label.value !== s.label) label.value = s.label;
    this.root.querySelectorAll<HTMLInputElement>('input[name="sol-display"]').forEach((r) => (r.checked = r.value === s.display));
    this.root.querySelectorAll<HTMLButtonElement>('#sol-colors button').forEach((b) =>
      b.classList.toggle('on', SOL_COLORS[+b.dataset.i!].value === s.color),
    );
    this.q('#sol-pick').classList.toggle('on', this.host.isPicking());
    this.q('#sol-pick').textContent = this.host.isPicking() ? 'Fertig' : 'Felder wählen';

    // Vorschau des Lösungsworts
    const letters = solutionLetters(p);
    const n = solutionLength(s);
    this.q('#sol-word').innerHTML = Array.from({ length: n }, (_, i) => {
      const l = letters[i];
      const hint = !l && s.target?.[i];
      return `<span class="${hint ? 'hint' : ''}"><i>${i + 1}</i>${l || hint || ''}</span>`;
    }).join('');

    // Hinweis auf den nächsten Buchstaben
    const next = this.host.nextNeeded();
    const nextEl = this.q('#sol-next');
    if (next) {
      nextEl.innerHTML = next.candidates
        ? `Nächster Buchstabe: <b>${next.letter}</b> (Nr. ${next.index + 1}) – ${next.candidates} passende ${next.candidates === 1 ? 'Feld ist' : 'Felder sind'} ${this.host.isPicking() ? 'blau umkreist' : 'verfügbar („Felder wählen“)'}`
        : `Nächster Buchstabe: <b>${next.letter}</b> (Nr. ${next.index + 1}) – noch kein freies Feld mit diesem Buchstaben`;
    } else if (s.target && s.cells.length >= s.target.length) {
      const ok = letters.join('') === s.target;
      nextEl.innerHTML = ok ? '✓ Lösungswort vollständig' : 'Die markierten Felder ergeben noch nicht das Lösungswort';
    } else {
      nextEl.textContent = s.cells.length ? '' : 'Felder wählen: Klick auf Buchstabenfelder fügt sie der Reihe nach hinzu.';
    }

    // Liste der Felder
    this.q('#sol-list').innerHTML = s.cells
      .map(
        (c, i) => `<li data-i="${i}">
          <span class="num">${i + 1}</span>
          <span class="let">${getLetter(p, c) || '·'}</span>
          <span class="pos">Zeile ${c.r + 1}, Spalte ${c.c + 1}</span>
          <button data-act="up" title="nach vorne">↑</button>
          <button data-act="down" title="nach hinten">↓</button>
          <button data-act="remove" title="entfernen">✕</button>
        </li>`,
      )
      .join('');
  }
}
