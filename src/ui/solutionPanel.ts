/**
 * Reiter „Lösungswort“ im Seitenpanel.
 * Das Wort im Textfeld gibt Länge und Reihenfolge vor; jeder Buchstabe bekommt ein Feld im Rätsel.
 */
import { normalizeInput, type Pos, type Puzzle, type Solution } from '../core/model';
import { realignCells, solutionStatus } from '../core/solution';
import { SOL_COLORS } from './layout';

export interface SolutionHost {
  getPuzzle(): Puzzle;
  /** Änderung am Lösungswort (mit Rückgängig) */
  updateSolution(fn: (s: Solution) => void, record?: boolean): void;
  enableSolution(on: boolean): void;
  /** Buchstabe, dem gerade ein Feld zugeordnet wird (null = keiner) */
  activeIndex(): number | null;
  setActive(i: number | null): void;
  autoAssign(): void;
  jumpToCell(pos: Pos): void;
  /** Rückgängig/Wiederholen des Editors (auch im Wortfeld, damit Zuordnungen mit zurückkommen) */
  undoRedo(redo: boolean): void;
}

export class SolutionPanel {
  private q = <T extends Element>(sel: string) => this.root.querySelector<T>(sel)!;
  private textStarted = { label: false };

  constructor(
    private root: HTMLElement,
    private host: SolutionHost,
  ) {
    // Reiter umschalten
    root.querySelectorAll<HTMLButtonElement>('.ptab').forEach((b) =>
      b.addEventListener('click', () => this.showTab(b.dataset.tab!)),
    );
    this.q<HTMLInputElement>('#sol-enabled').addEventListener('change', (e) => {
      const on = (e.target as HTMLInputElement).checked;
      host.enableSolution(on);
      if (on) setTimeout(() => this.q<HTMLInputElement>('#sol-target').focus(), 0);
    });
    // Wort ändern: erhaltene Buchstaben behalten ihr Feld
    const target = this.q<HTMLInputElement>('#sol-target');
    target.addEventListener('input', () => {
      const t = normalizeInput(target.value);
      if (t === host.getPuzzle().solution?.target) return;
      // jede Änderung einzeln rückgängig machbar
      host.updateSolution((s) => {
        s.cells = realignCells(s.target, t, s.cells);
        s.target = t;
      }, true);
    });
    target.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {
        e.preventDefault();
        e.stopPropagation();
        host.undoRedo(k === 'y' || e.shiftKey);
        target.value = host.getPuzzle().solution?.target ?? '';
      }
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
        // Enter im Wortfeld: gleich mit dem Zuordnen beginnen
        if (e.key === 'Enter' && el === target && host.getPuzzle().solution?.target) host.setActive(this.firstOpen());
      });
    }
    this.q('#sol-pick').addEventListener('click', () => host.setActive(host.activeIndex() === null ? this.firstOpen() : null));
    this.q('#sol-auto').addEventListener('click', () => host.autoAssign());
    // Kästchen des Wortes: diesen Buchstaben (neu) zuordnen
    this.q('#sol-word').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-i]');
      if (!b) return;
      const i = +b.dataset.i!;
      const c = host.getPuzzle().solution?.cells[i];
      host.setActive(host.activeIndex() === i ? null : i);
      if (c) host.jumpToCell(c);
    });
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
  }

  /** erster Buchstabe, der noch kein passendes Feld hat (sonst der erste) */
  private firstOpen(): number {
    const st = solutionStatus(this.host.getPuzzle());
    return st.find((x) => x.state !== 'ok')?.index ?? 0;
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
    if (document.activeElement !== target && normalizeInput(target.value) !== s.target) target.value = s.target;
    const label = this.q<HTMLInputElement>('#sol-label');
    if (document.activeElement !== label && label.value !== s.label) label.value = s.label;
    this.root.querySelectorAll<HTMLInputElement>('input[name="sol-display"]').forEach((r) => (r.checked = r.value === s.display));
    this.root.querySelectorAll<HTMLButtonElement>('#sol-colors button').forEach((b) =>
      b.classList.toggle('on', SOL_COLORS[+b.dataset.i!].value === s.color),
    );
    const active = this.host.activeIndex();
    const pick = this.q<HTMLButtonElement>('#sol-pick');
    pick.classList.toggle('on', active !== null);
    pick.textContent = active !== null ? 'Fertig' : 'Felder zuordnen';
    pick.disabled = !s.target;

    // Ein Kästchen pro Buchstabe, Zustand sichtbar
    const st = solutionStatus(p);
    this.q<HTMLButtonElement>('#sol-auto').disabled = !st.some((x) => !x.cell && x.candidates.length);
    const tip: Record<string, string> = {
      ok: 'hat ein Feld – Klick: anderes Feld wählen',
      open: 'noch ohne Feld – Klick: Feld wählen',
      missing: 'kommt im Rätsel (noch) nicht frei vor',
      mismatch: 'im zugeordneten Feld steht inzwischen ein anderer Buchstabe',
      empty: 'zugeordnetes Feld ist noch leer',
    };
    this.q('#sol-word').innerHTML = st
      .map((x) => {
        const cls = [x.state === 'ok' ? '' : x.state === 'open' ? 'open' : 'warn', x.index === active ? 'active' : ''].join(' ');
        return `<button data-i="${x.index}" class="${cls}" title="Nr. ${x.index + 1} „${x.letter}“: ${tip[x.state]}"><i>${x.index + 1}</i>${x.letter}</button>`;
      })
      .join('');

    // Status in Worten
    const nextEl = this.q('#sol-next');
    if (!s.target) {
      nextEl.innerHTML = 'Gib zuerst das <b>Lösungswort</b> ein – dann bekommt jeder Buchstabe ein Feld im Rätsel.';
    } else if (active !== null && st[active]) {
      const x = st[active];
      nextEl.innerHTML = x.candidates.length
        ? `Feld für <b>Nr. ${active + 1} „${x.letter}“</b> wählen: Klick auf ein blau umkreistes Feld (${x.candidates.length} ${x.candidates.length === 1 ? 'passt' : 'passen'}). Esc: fertig`
        : `<span class="w">Für <b>„${x.letter}“</b> (Nr. ${active + 1}) gibt es im Rätsel kein freies Feld.</span> Wort ändern oder ein Wort mit „${x.letter}“ einbauen.`;
    } else {
      const parts: string[] = [];
      const missing = st.filter((x) => x.state === 'missing');
      const mism = st.filter((x) => x.state === 'mismatch');
      const empty = st.filter((x) => x.state === 'empty');
      const open = st.filter((x) => x.state === 'open');
      if (missing.length) parts.push(`<span class="w">Kein Feld mit ${missing.map((x) => `„${x.letter}“ (Nr. ${x.index + 1})`).join(', ')} im Rätsel.</span>`);
      if (mism.length) parts.push(`<span class="w">Buchstabe geändert bei Nr. ${mism.map((x) => x.index + 1).join(', ')} – neues Feld wählen.</span>`);
      if (empty.length) parts.push(`Feld noch leer bei Nr. ${empty.map((x) => x.index + 1).join(', ')}.`);
      if (open.length) parts.push(`Noch ohne Feld: Nr. ${open.map((x) => x.index + 1).join(', ')}.`);
      nextEl.innerHTML = parts.length ? parts.join(' ') : '✓ Jeder Buchstabe hat ein Feld.';
    }
  }
}
