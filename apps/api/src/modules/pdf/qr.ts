import type { PDFPage, RGB } from 'pdf-lib';
import { rgb } from 'pdf-lib';
import { create } from 'qrcode';

/** Modules of white margin around the symbol (the QR standard's quiet zone). */
const QUIET_ZONE = 4;

/** The QR symbol for `text` as rows of dark (true) and light modules; error correction M. */
export function qrMatrix(text: string): boolean[][] {
  const { modules } = create(text, { errorCorrectionLevel: 'M' });
  const rows: boolean[][] = [];
  for (let r = 0; r < modules.size; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < modules.size; c += 1) row.push(Boolean(modules.get(r, c)));
    rows.push(row);
  }
  return rows;
}

/**
 * Draws the QR code for `text` as vector squares (sharp at any print size) in a `size` × `size` box whose lower-left
 * corner is (x, y), quiet zone included, on a white ground. Each row's dark runs are one rectangle.
 */
export function drawQr(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  size: number,
  color: RGB,
): void {
  const matrix = qrMatrix(text);
  const modules = matrix.length + 2 * QUIET_ZONE;
  const unit = size / modules;
  page.drawRectangle({ x, y, width: size, height: size, color: rgb(1, 1, 1) });
  matrix.forEach((row, r) => {
    const top = y + size - (r + QUIET_ZONE + 1) * unit;
    for (let c = 0; c < row.length;) {
      if (!row[c]) {
        c += 1;
        continue;
      }
      let end = c;
      while (end < row.length && row[end]) end += 1;
      page.drawRectangle({
        x: x + (c + QUIET_ZONE) * unit,
        y: top,
        width: (end - c) * unit,
        // A hair taller than a module, so adjacent rows never show a seam when printed.
        height: unit + 0.01,
        color,
      });
      c = end;
    }
  });
}
