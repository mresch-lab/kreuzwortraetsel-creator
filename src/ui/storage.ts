import { isPuzzle, type Puzzle } from '../core/model';

const PUZZLE_KEY = 'kwr.puzzle.v1';
const SETTINGS_KEY = 'kwr.settings.v1';

export interface Settings {
  validate: boolean;
  /** Rechteck-Hilfen */
  progress: boolean;
  openRuns: boolean;
  autoClue: boolean;
  forced: boolean;
  panelOpen: boolean;
  onlyIncomplete: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  validate: true,
  progress: true,
  openRuns: true,
  autoClue: false,
  forced: true,
  panelOpen: true,
  onlyIncomplete: false,
};

function read(k: string): unknown {
  try {
    const s = localStorage.getItem(k);
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}

function write(k: string, v: unknown): void {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* Speicher voll oder gesperrt – Autosave ist nur eine Bequemlichkeit */
  }
}

export const loadPuzzle = (): Puzzle | null => {
  const p = read(PUZZLE_KEY);
  return isPuzzle(p) ? p : null;
};
export const savePuzzle = (p: Puzzle) => write(PUZZLE_KEY, p);

export const loadSettings = (): Settings => ({ ...DEFAULT_SETTINGS, ...((read(SETTINGS_KEY) as Partial<Settings>) ?? {}) });
export const saveSettings = (s: Settings) => write(SETTINGS_KEY, s);

/** Rätsel als .json-Datei herunterladen. */
export function downloadPuzzle(p: Puzzle, name = 'kreuzwortraetsel'): void {
  const blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${name}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function readPuzzleFile(file: File): Promise<Puzzle> {
  const data = JSON.parse(await file.text());
  if (!isPuzzle(data)) throw new Error('Keine gültige Rätseldatei');
  return data;
}
