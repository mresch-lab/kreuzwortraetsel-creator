/**
 * SVG-Zeichner mit derselben Schnittstelle wie PdfPage (Millimeter, Ursprung oben links).
 * So entstehen PDF, SVG und PNG aus derselben Zeichenroutine. Kein DOM-Code.
 */
import type { FontName } from './pdfwriter';

/** Schrift im Bild: Helvetica/Arial wie im PDF */
const FONT = "Helvetica, Arial, 'Liberation Sans', sans-serif";

const n = (v: number) => (Math.round(v * 1000) / 1000).toString();
const gray = (g: number) => {
  const v = Math.round(g * 255);
  return `rgb(${v},${v},${v})`;
};
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export class SvgPage {
  els: string[] = [];
  private fill = '#000';
  private stroke = '#000';
  private lw = 0.25;

  fillColor(g: number): this {
    this.fill = gray(g);
    return this;
  }
  fillHex(hex: string): this {
    this.fill = hex;
    return this;
  }
  strokeColor(g: number): this {
    this.stroke = gray(g);
    return this;
  }
  strokeHex(hex: string): this {
    this.stroke = hex;
    return this;
  }
  lineWidth(mm: number): this {
    this.lw = mm;
    return this;
  }

  private strokeAttrs = () => `stroke="${this.stroke}" stroke-width="${n(this.lw)}"`;

  rect(x: number, y: number, w: number, h: number, mode: 'fill' | 'stroke' | 'both'): this {
    const f = mode === 'stroke' ? 'none' : this.fill;
    const s = mode === 'fill' ? 'stroke="none"' : this.strokeAttrs();
    this.els.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${f}" ${s}/>`);
    return this;
  }

  line(x1: number, y1: number, x2: number, y2: number): this {
    this.els.push(`<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" ${this.strokeAttrs()}/>`);
    return this;
  }

  polygon(pts: number[][]): this {
    this.els.push(`<polygon points="${pts.map(([x, y]) => `${n(x)},${n(y)}`).join(' ')}" fill="${this.fill}"/>`);
    return this;
  }

  arc(cx: number, cy: number, r: number, fromDeg: number, toDeg: number): this {
    if (Math.abs(toDeg - fromDeg) >= 360) {
      this.els.push(`<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="none" ${this.strokeAttrs()}/>`);
      return this;
    }
    const pt = (d: number) => [cx + r * Math.cos((d * Math.PI) / 180), cy + r * Math.sin((d * Math.PI) / 180)];
    const [sx, sy] = pt(fromDeg);
    const [ex, ey] = pt(toDeg);
    const large = Math.abs(toDeg - fromDeg) > 180 ? 1 : 0;
    this.els.push(`<path d="M ${n(sx)} ${n(sy)} A ${n(r)} ${n(r)} 0 ${large} 1 ${n(ex)} ${n(ey)}" fill="none" ${this.strokeAttrs()}/>`);
    return this;
  }

  text(x: number, y: number, s: string, font: FontName, sizeMm: number, scaleX = 1): this {
    const w = font === 'bold' ? 'bold' : 'normal';
    const t = scaleX === 1 ? `translate(${n(x)} ${n(y)})` : `translate(${n(x)} ${n(y)}) scale(${n(scaleX)} 1)`;
    this.els.push(`<text transform="${t}" font-family="${FONT}" font-weight="${w}" font-size="${n(sizeMm)}" fill="${this.fill}">${esc(s)}</text>`);
    return this;
  }

  textOutline(x: number, y: number, s: string, font: FontName, sizeMm: number): this {
    const w = font === 'bold' ? 'bold' : 'normal';
    this.els.push(
      `<text x="${n(x)}" y="${n(y)}" font-family="${FONT}" font-weight="${w}" font-size="${n(sizeMm)}" fill="none" ${this.strokeAttrs()} stroke-linejoin="round">${esc(s)}</text>`,
    );
    return this;
  }

  /** Fertiges SVG; Ausschnitt in mm. */
  toSvg(x: number, y: number, w: number, h: number): string {
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${n(w)}mm" height="${n(h)}mm" viewBox="${n(x)} ${n(y)} ${n(w)} ${n(h)}">` +
      `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="#fff"/>` +
      this.els.join('') +
      '</svg>'
    );
  }
}
