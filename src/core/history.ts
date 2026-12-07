import type { Puzzle } from './model';

/** Rückgängig/Wiederholen über Schnappschüsse des ganzen Rätsels. */
export class History {
  private past: string[] = [];
  private future: string[] = [];

  constructor(private limit = 300) {}

  /** Vor jeder Änderung aufrufen. */
  record(p: Puzzle): void {
    this.past.push(JSON.stringify(p));
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  undo(current: Puzzle): Puzzle | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(JSON.stringify(current));
    return JSON.parse(prev);
  }

  redo(current: Puzzle): Puzzle | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(JSON.stringify(current));
    return JSON.parse(next);
  }

  /** Letzten Schnappschuss zurückholen, ohne ihn wiederholbar zu machen (Verwerfen). */
  drop(): Puzzle | null {
    const prev = this.past.pop();
    return prev === undefined ? null : JSON.parse(prev);
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }
}
