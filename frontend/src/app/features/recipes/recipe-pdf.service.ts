import { Injectable } from '@angular/core';
import { recipeFacts } from './recipe-facts';
import { Detail, units } from './recipes.service';

// Isolate measurements from adjacent Hebrew and keep mixed fractions on one line.
export function isolateMeasurements(text: string) {
  return text.replace(/[<≈]?\d+(?: \d+\/\d+|[./–-]\d+|½)?(?:°[CF]|%| (?:kg|g|ml)\b)?/gu,
    value => '\u2066' + value.replace(' ', '\u00a0') + '\u2069');
}

export function pdfLines(text: string, fits: (line: string) => boolean) {
  const lines: string[] = [];
  const segments = new Intl.Segmenter('he', { granularity: 'grapheme' });
  for (const paragraph of text.split(/\r?\n/)) {
    let line = '';
    for (const token of isolateMeasurements(paragraph).match(/[^ \t]+/gu) ?? []) {
      const next = line ? line + ' ' + token : token;
      if (fits(next)) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = token;
      if (fits(line)) continue;
      line = '';
      for (const { segment } of segments.segment(token)) {
        if (line && !fits(line + segment)) {
          lines.push(line);
          line = '';
        }
        line += segment;
      }
    }
    lines.push(line);
  }
  return lines;
}

@Injectable({ providedIn: 'root' })
export class RecipePdfService {
  async download(item: Detail, image: HTMLImageElement | undefined, active: () => boolean) {
    const check = () => {
      if (!active()) throw new DOMException('Export cancelled', 'AbortError');
    };
    const style = getComputedStyle(document.documentElement);
    const token = (key: string) => style.getPropertyValue('--' + key).trim();
    const body = '400 36px ' + token('body');
    const heading = '700 52px ' + token('heading');
    const [{ jsPDF }, , , decoded] = await Promise.all([
      import('jspdf'),
      document.fonts.load(body, 'אב ABC'),
      document.fonts.load(heading, 'אב ABC'),
      image?.decode().then(() => image, () => undefined),
    ]);
    check();
    const pdf = new jsPDF({ format: 'a4', unit: 'mm' });
    const canvas = document.createElement('canvas');
    canvas.width = 1680;
    canvas.height = 2376;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas unavailable');
    const ctx = context;
    let page = 0;
    let y = 0;
    let bytes = 0;
    let pictured = false;
    const right = 1550;
    const width = 1420;

    function begin() {
      ctx.fillStyle = token('cream');
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = token('olive');
      ctx.font = body;
      ctx.fillText('THE COOK BOOK', right, 100);
      ctx.fillText(String(++page), 180, 100);
      ctx.fillStyle = token('gold');
      ctx.fillRect(130, 144, width, 3);
      y = 190;
    }

    // Only one A4 bitmap is live. Bound the compressed data retained by jsPDF as well.
    async function finish() {
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(value => value ? resolve(value) : reject(), 'image/jpeg', .92));
      check();
      bytes += blob.size;
      if (blob.type !== 'image/jpeg' || bytes > 12 * 1024 * 1024) throw new RangeError('PDF size');
      const jpeg = new Uint8Array(await blob.arrayBuffer());
      check();
      if (page > 1) pdf.addPage();
      pdf.addImage(jpeg, 'JPEG', 0, 0, 210, 297, String(page));
    }

    const gap = 12;
    const lineHeight = 56;
    async function write(text: string, title = false, step?: number) {
      const font = title ? heading : body;
      const height = title ? 78 : lineHeight;
      const gutter = step ? 110 : 0;
      ctx.font = font;
      const lines = pdfLines(text, line => ctx.measureText(line).width <= width - gutter);
      for (const [index, line] of lines.entries()) {
        const reserve = title && index === lines.length - 1 ? gap + lineHeight : 0;
        const newPage = y + height + reserve > 2250;
        if (newPage) {
          await finish();
          begin();
        }
        ctx.font = font;
        ctx.fillStyle = token(title || step ? 'olive' : 'chocolate');
        if (step && (!index || newPage)) {
          ctx.fillText(String(step), right, y + height / 2, gutter - gap);
        }
        ctx.fillText(line, right - gutter, y + height / 2);
        y += height;
      }
      y += gap;
    }

    try {
      begin();
      if (decoded?.naturalWidth && decoded.naturalHeight) {
        const scale = Math.min(width / decoded.naturalWidth, 420 / decoded.naturalHeight);
        const w = decoded.naturalWidth * scale;
        const h = decoded.naturalHeight * scale;
        try {
          ctx.drawImage(decoded, (canvas.width - w) / 2, y, w, h);
          y += h + 24;
          pictured = true;
        } catch {
          // A private image can disappear between decode and drawing.
          pictured = false;
        }
      }
      await write(item.name, true);
      await write([item.category.name, ...recipeFacts(item)].join(' · '));
      await write(item.description);
      await write('מצרכים', true);
      for (const line of item.ingredients) {
        await write(line.quantity === null ? line.name + ' ' + units[line.unit]
          : line.quantity + ' ' + units[line.unit] + ' ' + line.name);
      }
      await write('אופן ההכנה', true);
      for (const [index, step] of item.steps.entries()) await write(step.instruction, false, index + 1);
      await finish();
      check();
      const blob = pdf.output('blob');
      check();
      const url = URL.createObjectURL(blob);
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = 'recipe-' + item.id + '.pdf';
        check();
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      return pictured;
    } finally {
      canvas.width = canvas.height = 0;
    }
  }
}
