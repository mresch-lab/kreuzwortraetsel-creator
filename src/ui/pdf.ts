/**
 * PDF-Export (A4, fixe Millimeter-Maße): Rätselseite und/oder Lösungsseite in einer Datei.
 */
import { buildIndex, isStraight, startPos, wordsAtClue, type BlockStyle, type Puzzle, type Word } from '../core/model';
import { darkEdges, filledCells, fillOf, puzzleArea } from '../core/fill';
import { plainText } from '../core/textfit';
import { A4, PdfDocument, type PdfPage } from '../core/pdfwriter';
import { SvgPage } from '../core/svgwriter';

/** Zeichenfläche: PDF-Seite oder SVG (gleiche Schnittstelle) */
type Page = PdfPage | SvgPage;
import { CELL, SOL, clueTextBox, fitClueWith, solNumBox, solRowBox, type SolRow } from './layout';
import { DARK_GAP, solutionRowFor } from './render';

// ---- Stellschrauben (Millimeter) ----
export const PDF = {
  margin: 15, // Seitenrand
  maxCell: 12, // größte automatische Feldgröße
  minCell: 5, // kleinste sinnvolle Feldgröße
  titleSize: 5.5, // Schriftgröße Titel (mm)
  titleGap: 9, // Abstand Titel → Rätsel
  gridLine: 0.25, // Linienstärke Felder
  frameLine: 0.6, // Linienstärke Außenrahmen (Rechteck-Rätsel)
  clueScale: 0.82, // Helvetica schmal gezogen ≈ Arial Narrow
  letterSize: 20, // Buchstaben im Lösungsblatt (Zeichen-Einheiten, Feld = 40)
  hatchLines: 5, // Schraffur-Linien pro Feld (Sperrfelder)
  hatchLine: 0.18, // Linienstärke Schraffur
  blockGray: 0.78, // Grauwert für graue Sperrfelder (0 = schwarz, 1 = weiß)
};

export interface PdfOptions {
  title: string;
  puzzlePage: boolean;
  solutionPage: boolean;
  /** Feldgröße in mm; 0 = automatisch */
  cellMm: number;
}

interface Area {
  minR: number;
  minC: number;
  rows: number;
  cols: number;
}

/** Bereich, der gedruckt wird: Rahmen (Rechteck) bzw. alle Felder (frei). */
export function printArea(p: Puzzle): Area {
  const b = puzzleArea(p);
  if (!b) return { minR: 0, minC: 0, rows: p.frame.rows, cols: p.frame.cols };
  return { minR: b.minR, minC: b.minC, rows: b.maxR - b.minR + 1, cols: b.maxC - b.minC + 1 };
}

/** Größte Feldgröße, bei der das Rätsel noch auf die A4-Seite passt. */
export function maxFitMm(p: Puzzle, _withTitle = true): number {
  const a = printArea(p);
  void a;
  const w = A4.w - 2 * PDF.margin;
  // Lösungsseite hat immer eine Titelzeile („Lösung“) → mit Titel rechnen
  const h = A4.h - 2 * PDF.margin - (PDF.titleGap + PDF.titleSize);
  // Rätsel samt Lösungszeile darunter (auch verschoben)
  const b = printBox(p);
  const cols = (b.x1 - b.x0) / CELL;
  const rows = (b.y1 - b.y0) / CELL;
  return Math.floor(Math.min(w / cols, h / rows) * 2) / 2;
}

/** Gedruckte Fläche in Weltkoordinaten: Rätselbereich plus Lösungszeile unter dem Rätsel. */
function printBox(p: Puzzle): { x0: number; y0: number; x1: number; y1: number } {
  const a = printArea(p);
  const b = { x0: a.minC * CELL, y0: a.minR * CELL, x1: (a.minC + a.cols) * CELL, y1: (a.minR + a.rows) * CELL };
  const row = p.solution?.display === 'below' ? solutionRowFor(p) : null;
  if (row) {
    const r = solRowBox(row);
    b.x0 = Math.min(b.x0, r.x0);
    b.y0 = Math.min(b.y0, r.y0);
    b.x1 = Math.max(b.x1, r.x1);
    b.y1 = Math.max(b.y1, r.y1);
  }
  return b;
}

/** Vorschlag: so groß wie möglich, aber höchstens PDF.maxCell (Zeitungsgröße). */
export function autoCellMm(p: Puzzle, withTitle: boolean): number {
  return Math.min(PDF.maxCell, maxFitMm(p, withTitle));
}

// Messung mit Arial/Helvetica (gleiche Laufweiten) – passend zu den PDF-Standardschriften
const ctx = document.createElement('canvas').getContext('2d')!;
function measureBold(text: string, size: number): number {
  ctx.font = `bold ${size}px Arial, Helvetica, 'Liberation Sans', sans-serif`;
  return ctx.measureText(text).width;
}
const measureClue = (t: string, size: number) => measureBold(t, size) * PDF.clueScale;

export function buildPdf(p: Puzzle, o: PdfOptions): Uint8Array {
  const doc = new PdfDocument();
  const cell = o.cellMm || autoCellMm(p, !!o.title.trim());
  if (o.puzzlePage) drawPage(doc.addPage(), p, o, cell, false);
  if (o.solutionPage) drawPage(doc.addPage(), p, o, cell, true);
  return doc.toBytes(o.title.trim() || 'Kreuzworträtsel');
}

/** Zeichnet Rätsel- bzw. Lösungsseite; bare = ohne Titel (für Bild-Export). Gibt die Rätselfläche in mm zurück. */
function drawPage(pg: Page, p: Puzzle, o: PdfOptions, cell: number, solution: boolean, bare = false): { x: number; y: number; w: number; h: number } {
  const a = printArea(p);
  const k = cell / CELL; // mm pro Zeichen-Einheit
  const title = o.title.trim();
  let top = PDF.margin;
  const box = printBox(p);
  // ganze Fläche (inkl. Lösungszeile) waagrecht zentrieren
  const bx = (A4.w - ((box.x1 - box.x0) / CELL) * cell) / 2;
  const ox = bx + (a.minC * CELL - box.x0) * k; // linke Kante des Rätsels
  if (!bare && (title || solution)) {
    // Titel bündig mit dem linken Rand des Rätsels
    const t = solution ? (title ? `${title} – Lösung` : 'Lösung') : title;
    const size = PDF.titleSize;
    pg.fillColor(0).text(ox, top + size * 0.75, t, 'bold', size);
    top += PDF.titleGap + size * 0.4;
  }
  const oy = top + (a.minR * CELL - box.y0) * k; // obere Kante des Rätsels
  // Weltkoordinaten (Zeichen-Einheiten) → mm auf der Seite
  const X = (wx: number) => ox + (wx - a.minC * CELL) * k;
  const Y = (wy: number) => oy + (wy - a.minR * CELL) * k;

  const idx = buildIndex(p);
  pg.lineWidth(PDF.gridLine).strokeColor(0);

  // Buchstabenfelder
  for (const [key, info] of idx) {
    if (!info.letterWords.length) continue;
    const [r, c] = key.split(',').map(Number);
    pg.fillColor(1).rect(X(c * CELL), Y(r * CELL), cell, cell, 'both');
    const ch = p.letters[key];
    if (solution && ch) {
      const size = PDF.letterSize;
      const w = measureBold(ch, size);
      pg.fillColor(0).text(X(c * CELL + CELL / 2 - w / 2), Y(r * CELL + CELL / 2 + size * 0.36), ch, 'bold', size * k);
    }
  }

  // Sperrfelder
  const style = fillOf(p).style;
  for (const f of filledCells(p)) drawBlock(pg, X(f.c * CELL), Y(f.r * CELL), cell, style);
  pg.fillColor(0).strokeColor(0).lineWidth(PDF.gridLine);

  // Lösungsfelder: einfärben, Kreis mit Lücke, Nummer
  const sol = p.solution;
  if (sol) {
    sol.cells.forEach((c, i) => {
      if (!c) return; // Buchstabe noch ohne Feld
      const x = X(c.c * CELL);
      const y = Y(c.r * CELL);
      if (sol.color) {
        pg.fillHex(sol.color).rect(x, y, cell, cell, 'both');
        const ch = p.letters[`${c.r},${c.c}`];
        if (solution && ch) {
          const size = PDF.letterSize;
          const w = measureBold(ch, size);
          pg.fillColor(0).text(X(c.c * CELL + CELL / 2 - w / 2), Y(c.r * CELL + CELL / 2 + size * 0.36), ch, 'bold', size * k);
        }
      }
      pg.strokeColor(0).lineWidth(SOL.stroke * k * 0.9);
      pg.arc(x + SOL.cx * k, y + SOL.cy * k, SOL.r * k, 0, 360);
      // Nummer rechts unten, mit Rand in Hintergrundfarbe über dem Kreis
      const num = String(i + 1);
      const nx = x + (SOL.numRight - measureBold(num, SOL.numSize)) * k;
      const ny = y + SOL.numY * k;
      // Rechteck in Hintergrundfarbe hinter der Zahl unterbricht den Kreis gleichmäßig
      const nb = solNumBox(i + 1);
      if (sol.color) pg.fillHex(sol.color);
      else pg.fillColor(1);
      pg.rect(x + nb.x * k, y + nb.y * k, nb.w * k, nb.h * k, 'fill');
      pg.fillColor(0).text(nx, ny, num, 'bold', SOL.numSize * k);
    });
    pg.lineWidth(PDF.gridLine).strokeColor(0);
    drawSolutionRow(pg, p, a, X, Y, k, cell, solution);
  }

  // Fragekästchen
  const done = new Set<string>();
  for (const w of p.words) {
    const ck = `${w.clue.r},${w.clue.c}`;
    if (done.has(ck)) continue;
    done.add(ck);
    const ws = wordsAtClue(p, w.clue);
    const split = ws.length > 1;
    const x0 = w.clue.c * CELL;
    const y0 = w.clue.r * CELL;
    pg.fillColor(0).rect(X(x0), Y(y0), cell, cell, 'both');
    if (split) {
      pg.strokeColor(1).lineWidth(0.15).line(X(x0 + 3), Y(y0 + CELL / 2), X(x0 + CELL - 3), Y(y0 + CELL / 2));
      pg.strokeColor(0).lineWidth(PDF.gridLine);
    }
    ws.forEach((cw, i) => {
      const box = clueTextBox(split, (i === 0 ? 0 : 1) as 0 | 1);
      const fit = fitClueWith(cw.text, split, measureClue);
      const lh = fit.size * 1.08;
      let lines = fit.lines.map(plainText);
      if (fit.overflow) {
        const max = Math.max(1, Math.floor(box.h / lh));
        if (lines.length > max) lines = [...lines.slice(0, max - 1), lines[max - 1].replace(/-?$/, '') + '…'];
      }
      const total = Math.min(lines.length * lh, box.h);
      const first = y0 + box.y + (box.h - total) / 2 + fit.size * 0.8;
      const cx = x0 + box.x + box.w / 2;
      pg.fillColor(1);
      lines.forEach((l, j) => {
        const lw = measureClue(l, fit.size);
        pg.text(X(cx - lw / 2), Y(first + j * lh), l, 'bold', fit.size * k, PDF.clueScale);
      });
    });
  }

  // Weiße Trennlinien zwischen benachbarten dunklen Feldern
  pg.strokeColor(1).lineWidth(DARK_GAP * k);
  for (const e of darkEdges(p)) {
    const x = (e.c + 1) * CELL;
    const y = (e.r + 1) * CELL;
    if (e.side === 'right') pg.line(X(x), Y(e.r * CELL), X(x), Y(y));
    else pg.line(X(e.c * CELL), Y(y), X(x), Y(y));
  }
  pg.strokeColor(0).lineWidth(PDF.gridLine);

  // Pfeile
  pg.fillColor(0);
  for (const w of p.words) {
    const ws = wordsAtClue(p, w.clue);
    drawArrow(pg, w, ws.length > 1 ? ws.findIndex((x) => x.id === w.id) : -1, X, Y);
  }

  // Außenrahmen beim Rechteck-Rätsel
  if (p.mode === 'rect') {
    pg.lineWidth(PDF.frameLine).strokeColor(0).rect(ox, oy, a.cols * cell, a.rows * cell, 'stroke');
  }
  return { x: X(box.x0), y: Y(box.y0), w: (box.x1 - box.x0) * k, h: (box.y1 - box.y0) * k };
}

// ---- Bild-Export (PNG in die Zwischenablage, SVG als Datei) ----
export const IMAGE = {
  dpi: 300, // Auflösung des PNG (bei der Feldgröße unten)
  cellMm: 10, // Feldgröße im Bild (bestimmt mit dpi die Pixelgröße)
  margin: 1, // weißer Rand ums Bild (mm)
  maxPx: 8000, // größte Kantenlänge, damit der Browser nicht streikt
};

/** Rätsel (leer) oder Lösung (ausgefüllt) als SVG – Größe in mm, ohne Titel. */
export function buildSvg(p: Puzzle, solution: boolean): { svg: string; wMm: number; hMm: number } {
  const pg = new SvgPage();
  const o: PdfOptions = { title: '', puzzlePage: true, solutionPage: solution, cellMm: IMAGE.cellMm };
  const r = drawPage(pg, p, o, IMAGE.cellMm, solution, true);
  const m = IMAGE.margin;
  const w = r.w + 2 * m;
  const h = r.h + 2 * m;
  return { svg: pg.toSvg(r.x - m, r.y - m, w, h), wMm: w, hMm: h };
}

/** SVG → hochauflösendes PNG. */
export function renderPng(p: Puzzle, solution: boolean): Promise<Blob> {
  const { svg, wMm, hMm } = buildSvg(p, solution);
  let scale = IMAGE.dpi / 25.4; // Pixel pro mm
  scale = Math.min(scale, IMAGE.maxPx / Math.max(wMm, hMm));
  const W = Math.round(wMm * scale);
  const H = Math.round(hMm * scale);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d')!;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, W, H);
      g.drawImage(img, 0, 0, W, H);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG fehlgeschlagen'))), 'image/png');
    };
    img.onerror = () => reject(new Error('SVG konnte nicht gezeichnet werden'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

/** Datei herunterladen (Fallback bzw. SVG). */
export function downloadBlob(blob: Blob, filename: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Ein Sperrfeld: schraffiert (/), schwarz oder grau. */
function drawBlock(pg: Page, x: number, y: number, s: number, style: BlockStyle): void {
  pg.strokeColor(0).lineWidth(PDF.gridLine);
  if (style === 'black') return void pg.fillColor(0).rect(x, y, s, s, 'both');
  if (style === 'gray') return void pg.fillColor(PDF.blockGray).rect(x, y, s, s, 'both');
  pg.fillColor(1).rect(x, y, s, s, 'both');
  pg.lineWidth(PDF.hatchLine);
  const step = s / PDF.hatchLines;
  for (let i = 1; i < 2 * PDF.hatchLines; i++) {
    const t = i * step;
    pg.line(x + Math.min(t, s), y + Math.max(0, t - s), x + Math.max(0, t - s), y + Math.min(t, s));
  }
  pg.lineWidth(PDF.gridLine);
}

/** Lösungszeile: unter dem Rätsel oder im Rätsel. */
function drawSolutionRow(
  pg: Page,
  p: Puzzle,
  a: Area,
  X: (v: number) => number,
  Y: (v: number) => number,
  k: number,
  cell: number,
  solution: boolean,
): void {
  void a;
  const row: SolRow | null = solutionRowFor(p);
  if (!row) return;
  const color = p.solution?.color ?? null;
  if (row.label) {
    const l = row.label;
    if (l.inline) {
      if (color) pg.fillHex(color);
      else pg.fillColor(0.89);
      pg.rect(X(l.x), Y(l.y), cell, cell, 'both');
      const fit = fitClueWith(l.text, false, measureClue);
      const lh = fit.size * 1.08;
      const box = clueTextBox(false, 0);
      const first = l.y + box.y + (box.h - Math.min(fit.lines.length * lh, box.h)) / 2 + fit.size * 0.8;
      pg.fillColor(0);
      fit.lines.map(plainText).forEach((line, j) => pg.text(X(l.x + 3), Y(first + j * lh), line, 'bold', fit.size * k, PDF.clueScale));
    } else {
      const size = 14;
      const w = measureBold(l.text, size);
      pg.fillColor(0).text(X(l.x + l.w - 8 - w), Y(l.y + CELL / 2 + 5), l.text, 'bold', size * k);
    }
  }
  for (const bx of row.boxes) {
    if (color) pg.fillHex(color);
    else pg.fillColor(1);
    pg.rect(X(bx.x), Y(bx.y), cell, cell, 'both');
    pg.fillColor(0).text(X(bx.x + SOL.boxNumX), Y(bx.y + SOL.boxNumY), String(bx.n), 'bold', SOL.boxNumSize * k);
    // Lösungsblatt: das Lösungswort selbst
    const ch = p.solution?.target[bx.n - 1] || bx.letter;
    if (solution && ch) {
      const size = PDF.letterSize;
      const w = measureBold(ch, size);
      pg.text(X(bx.x + CELL / 2 - w / 2), Y(bx.y + CELL / 2 + size * 0.36), ch, 'bold', size * k);
    }
  }
}

/** Gleiche Geometrie wie am Bildschirm (render.ts), nur in mm. */
function drawArrow(pg: Page, w: Word, half: number, X: (v: number) => number, Y: (v: number) => number): void {
  const s = startPos(w);
  const x = s.c * CELL;
  const y = s.r * CELL;
  const T = 4.2;
  const L = 6.5;
  const tri = (pts: number[][]) => pg.polygon(pts.map(([px, py]) => [X(px), Y(py)]));
  const bar = (bx: number, by: number, bw: number, bh: number) => pg.rect(X(bx), Y(by), X(bx + bw) - X(bx), Y(by + bh) - Y(by), 'fill');
  if (isStraight(w)) {
    if (w.dir === 'across') {
      const yc = half === 0 ? y + CELL / 4 : half === 1 ? y + (3 * CELL) / 4 : y + CELL / 2;
      tri([[x, yc - T], [x + L, yc], [x, yc + T]]);
    } else {
      const xc = x + CELL / 2;
      tri([[xc - T, y], [xc + T, y], [xc, y + L]]);
    }
    return;
  }
  const a = 2.5;
  const lw = 1.4;
  const m = CELL / 2;
  switch (w.start) {
    case 'below':
      bar(x + a, y, lw, m);
      tri([[x + a, y + m - T], [x + a + L, y + m], [x + a, y + m + T]]);
      break;
    case 'above':
      bar(x + a, y + m, lw, m);
      tri([[x + a, y + m - T], [x + a + L, y + m], [x + a, y + m + T]]);
      break;
    case 'right':
      bar(x, y + a, m, lw);
      tri([[x + m - T, y + a], [x + m + T, y + a], [x + m, y + a + L]]);
      break;
    case 'left':
      bar(x + m, y + a, m, lw);
      tri([[x + m - T, y + a], [x + m + T, y + a], [x + m, y + a + L]]);
      break;
  }
}

export function downloadPdf(bytes: Uint8Array, name: string): void {
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${name}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
