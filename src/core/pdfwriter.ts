/**
 * Minimaler PDF-Schreiber (Vektorgrafik + Standardschriften Helvetica).
 * Koordinaten in Millimetern, Ursprung oben links – umgerechnet wird intern.
 * Kein DOM-Code, keine Abhängigkeiten.
 */

const MM = 72 / 25.4; // Punkt pro Millimeter
export const A4 = { w: 210, h: 297 };

export type FontName = 'bold' | 'regular';

/** Windows-1252 (WinAnsi) für Umlaute, ß, „“ – … usw. */
const CP1252: Record<string, number> = {
  '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89,
  'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95,
  '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f,
};

function encodeText(s: string): string {
  let out = '';
  for (const ch of s) {
    let code = CP1252[ch] ?? ch.charCodeAt(0);
    if (code > 255) code = 0x3f; // „?“ für Unbekanntes
    if (ch === '(' || ch === ')' || ch === '\\') out += '\\' + ch;
    else if (code < 32 || code > 126) out += '\\' + code.toString(8).padStart(3, '0');
    else out += ch;
  }
  return out;
}

const n = (v: number) => (Math.round(v * 1000) / 1000).toString();

export class PdfPage {
  ops: string[] = [];

  private x = (mm: number) => n(mm * MM);
  private y = (mm: number) => n((A4.h - mm) * MM);

  fillColor(gray: number): this {
    this.ops.push(`${n(gray)} g`);
    return this;
  }

  /** Füllfarbe als #rrggbb */
  fillHex(hex: string): this {
    const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    this.ops.push(`${v.map(n).join(' ')} rg`);
    return this;
  }

  /** Kreisbogen (Mittelpunkt, Radius in mm; Winkel in Grad, 0 = rechts, im Uhrzeigersinn wie am Bildschirm) */
  arc(cx: number, cy: number, r: number, fromDeg: number, toDeg: number): this {
    const segs = Math.max(1, Math.ceil(Math.abs(toDeg - fromDeg) / 90));
    const step = (toDeg - fromDeg) / segs;
    const pt = (deg: number) => {
      const a = (deg * Math.PI) / 180;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    };
    const [sx, sy] = pt(fromDeg);
    let path = `${this.x(sx)} ${this.y(sy)} m`;
    for (let i = 0; i < segs; i++) {
      const a0 = ((fromDeg + i * step) * Math.PI) / 180;
      const a1 = ((fromDeg + (i + 1) * step) * Math.PI) / 180;
      const k = (4 / 3) * Math.tan((a1 - a0) / 4);
      const p0 = [cx + r * Math.cos(a0), cy + r * Math.sin(a0)];
      const p3 = [cx + r * Math.cos(a1), cy + r * Math.sin(a1)];
      const p1 = [p0[0] - k * r * Math.sin(a0), p0[1] + k * r * Math.cos(a0)];
      const p2 = [p3[0] + k * r * Math.sin(a1), p3[1] - k * r * Math.cos(a1)];
      path += ` ${this.x(p1[0])} ${this.y(p1[1])} ${this.x(p2[0])} ${this.y(p2[1])} ${this.x(p3[0])} ${this.y(p3[1])} c`;
    }
    this.ops.push(path + ' S');
    return this;
  }

  strokeHex(hex: string): this {
    const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    this.ops.push(`${v.map(n).join(' ')} RG`);
    return this;
  }

  /** Nur die Umrisslinie des Textes (für den weißen Rand um Zahlen); Strichstärke vorher mit lineWidth. */
  textOutline(x: number, y: number, s: string, font: FontName, sizeMm: number): this {
    const f = font === 'bold' ? 'F1' : 'F2';
    this.ops.push(`q 1 j 1 J BT /${f} ${n(sizeMm * MM)} Tf 1 Tr ${this.x(x)} ${this.y(y)} Td (${encodeText(s)}) Tj ET Q`);
    return this;
  }

  strokeColor(gray: number): this {
    this.ops.push(`${n(gray)} G`);
    return this;
  }

  lineWidth(mm: number): this {
    this.ops.push(`${n(mm * MM)} w`);
    return this;
  }

  rect(x: number, y: number, w: number, h: number, mode: 'fill' | 'stroke' | 'both'): this {
    this.ops.push(`${this.x(x)} ${this.y(y + h)} ${n(w * MM)} ${n(h * MM)} re ${mode === 'fill' ? 'f' : mode === 'stroke' ? 'S' : 'B'}`);
    return this;
  }

  line(x1: number, y1: number, x2: number, y2: number): this {
    this.ops.push(`${this.x(x1)} ${this.y(y1)} m ${this.x(x2)} ${this.y(y2)} l S`);
    return this;
  }

  polygon(pts: number[][]): this {
    const [first, ...rest] = pts;
    this.ops.push(`${this.x(first[0])} ${this.y(first[1])} m ${rest.map((p) => `${this.x(p[0])} ${this.y(p[1])} l`).join(' ')} h f`);
    return this;
  }

  /** Text mit Grundlinie bei (x, y); scaleX < 1 ergibt eine schmale Schrift. */
  text(x: number, y: number, s: string, font: FontName, sizeMm: number, scaleX = 1): this {
    const f = font === 'bold' ? 'F1' : 'F2';
    this.ops.push(`BT /${f} ${n(sizeMm * MM)} Tf ${n(scaleX * 100)} Tz ${this.x(x)} ${this.y(y)} Td (${encodeText(s)}) Tj ET`);
    return this;
  }
}

export class PdfDocument {
  pages: PdfPage[] = [];

  addPage(): PdfPage {
    const p = new PdfPage();
    this.pages.push(p);
    return p;
  }

  /** Fertige PDF-Datei als Bytes. */
  toBytes(title = 'Kreuzworträtsel'): Uint8Array {
    const objs: string[] = [];
    const add = (s: string) => objs.push(s) - 1 + 1; // Objektnummer (1-basiert)
    const catalog = add('');
    const pagesObj = add('');
    const fBold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const fReg = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const kids: number[] = [];
    for (const pg of this.pages) {
      const content = pg.ops.join('\n');
      const c = add(`<< /Length ${latin1Length(content)} >>\nstream\n${content}\nendstream`);
      kids.push(
        add(
          `<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${n(A4.w * MM)} ${n(A4.h * MM)}] /Resources << /Font << /F1 ${fBold} 0 R /F2 ${fReg} 0 R >> >> /Contents ${c} 0 R >>`,
        ),
      );
    }
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
    objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    const info = add(`<< /Title (${encodeText(title)}) /Producer (Kreuzwortraetsel Creator) >>`);

    let out = '%PDF-1.4\n%âãÏÓ\n';
    const offsets: number[] = [];
    objs.forEach((o, i) => {
      offsets.push(latin1Length(out));
      out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    });
    const xref = latin1Length(out);
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) out += `${off.toString().padStart(10, '0')} 00000 n \n`;
    out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return bytes;
  }
}

function latin1Length(s: string): number {
  return s.length; // alle Zeichen sind bereits als einzelne Bytes kodiert
}
