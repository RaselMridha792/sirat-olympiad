import { type CertificateType, SITE_NAME } from '@sirat/shared';
import type { PDFImage } from 'pdf-lib';
import { MARK_IMAGE, readAsset } from '../pdf/pdf-assets';
import { PDF_COLORS as COLOR } from '../pdf/pdf-colors';
import { drawQr } from '../pdf/qr';
import { ShapedPdf, type TextStyle } from '../pdf/shaped-pdf';
import { CERTIFICATE_PDF_TEXTS, type CertificatePdfLocale } from './certificate-pdf.texts';

/** A4 landscape, in points. */
export const A4_LANDSCAPE = { width: 841.89, height: 595.28 } as const;

const TIME_ZONE = 'Asia/Dhaka';

/** C1's CERT_TEMPLATE_LIMITS.signatoriesMax (exam's #42); read from @sirat/shared once that is on main. */
const SIGNATORIES_MAX = 3;

export interface CertificatePdfSignatory {
  name: string;
  title: string;
  /** The signature image (C1's certificate_images), or null. */
  image: { contentType: 'image/png' | 'image/jpeg'; data: Uint8Array } | null;
}

/** The pinned template version's texts in the PDF's language (C1), or null for the built-in default. */
export interface CertificatePdfTemplate {
  title: string;
  body: string;
  signatories: CertificatePdfSignatory[];
}

/** Everything the certificate prints. No email, no participant ID. */
export interface CertificatePdfInput {
  type: CertificateType;
  roundName: string;
  /** name_on_certificate: the name copied at issue. */
  name: string;
  issuedAt: string;
  serial: string;
  verificationCode: string;
  /** APP_URL + /verify/ + the code: printed and in the QR code. */
  verifyUrl: string;
  demo: boolean;
  template: CertificatePdfTemplate | null;
}

/** Fills {name}, {round} and {date}; a template is checked on save (C1), so no other brace reaches here. */
export function fillCertificateText(
  text: string,
  values: { name: string; round: string; date: string },
): string {
  return text.replace(/\{(name|round|date)\}/g, (_, key: keyof typeof values) => values[key]);
}

/**
 * The certificate as an A4 landscape PDF (core C2, the lead's approval of 2026-11-11): the frame and the mark, the
 * title, the name (largest, shrunk to fit), the body, the signatories of the pinned template version (none for the
 * built-in default), the issue date, the serial, and a QR code with the verify link. A demo certificate says so.
 * Deterministic: the same input gives the same bytes. A change here or in the texts bumps CERTIFICATE_PDF_LAYOUT.
 */
export async function renderCertificatePdf(
  input: CertificatePdfInput,
  locale: CertificatePdfLocale,
): Promise<Uint8Array> {
  const t = CERTIFICATE_PDF_TEXTS[locale];
  const tag = locale === 'bn' ? 'bn-BD' : 'en-GB';
  // The web's formatting (Asia/Dhaka; Bangla digits in bn), so the PDF and the site say the same thing.
  const date = new Intl.DateTimeFormat(tag, {
    timeZone: TIME_ZONE,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(input.issuedAt));
  const texts = input.template ?? { ...t.defaults[input.type], signatories: [] };
  const values = { name: input.name, round: input.roundName, date };
  const title = fillCertificateText(texts.title, values);
  const body = fillCertificateText(texts.body, values);

  const site = SITE_NAME[locale];
  const pdf = await ShapedPdf.create({ title: `${title} | ${site}`, language: locale });
  const { width: W, height: H } = A4_LANDSCAPE;
  const page = pdf.addPage(A4_LANDSCAPE);
  const center = W / 2;

  // The frame: a green border and a gold line inside it.
  page.drawRectangle({
    x: 18,
    y: 18,
    width: W - 36,
    height: H - 36,
    borderColor: COLOR.primary,
    borderWidth: 3,
  });
  page.drawRectangle({
    x: 28,
    y: 28,
    width: W - 56,
    height: H - 56,
    borderColor: COLOR.gold,
    borderWidth: 1,
  });

  // The mark, the programme's name and the title.
  const mark = await pdf.doc.embedPng(readAsset('images', MARK_IMAGE));
  page.drawImage(mark, { x: center - 26, y: H - 100, width: 52, height: 52 });
  const siteStyle: TextStyle = { size: 13, bold: true, color: COLOR.primaryStrong };
  pdf.textCentered(site, center, H - 120, {
    ...siteStyle,
    size: pdf.fitSize(site, W - 200, siteStyle, 9),
  });
  // The middle: title, demo line, name, a gold rule and the body, measured first and centred in the band between the
  // header and the bottom row, so a short text sits in the middle and a long one never runs into the signatures.
  const BAND_TOP = H - 138;
  const BAND_BOTTOM = 172;
  const titleStyle: TextStyle = { size: 30, bold: true, color: COLOR.ink };
  const titleFit = pdf.fitLines(title, W - 200, titleStyle, 2, 16);
  const nameStyle: TextStyle = { size: 34, bold: true, color: COLOR.primaryStrong };
  const nameFit = pdf.fitLines(input.name, W - 220, nameStyle, 2, 16);
  const titleHeight = titleFit.lines.length * (titleFit.size + 6);
  const demoHeight = input.demo ? 24 : 0;
  const nameHeight = 22 + nameFit.lines.length * (nameFit.size + 8);
  const ruleGap = 30;
  const bodyStyle: TextStyle = { size: 14, color: COLOR.ink };
  const bodyRoom = BAND_TOP - BAND_BOTTOM - titleHeight - demoHeight - nameHeight - ruleGap;
  const bodyFit = fitBody(pdf, body, W - 240, bodyStyle, bodyRoom);
  const bodyHeight = bodyFit.lines.length * (bodyFit.size + 7);
  const total = titleHeight + demoHeight + nameHeight + ruleGap + bodyHeight;
  let y = BAND_TOP - Math.max(0, (BAND_TOP - BAND_BOTTOM - total) / 2);

  for (const line of titleFit.lines) {
    y -= titleFit.size;
    pdf.textCentered(line, center, y, { ...titleStyle, size: titleFit.size });
    y -= 6;
  }
  if (input.demo) {
    y -= 16;
    pdf.textCentered(t.demo, center, y, { size: 13, bold: true, color: COLOR.dangerStrong });
    y -= 8;
  }
  // The name: the largest line; a long one shrinks, then takes a second line (nothing is cut).
  y -= 22;
  for (const line of nameFit.lines) {
    y -= nameFit.size;
    pdf.textCentered(line, center, y, { ...nameStyle, size: nameFit.size });
    y -= 8;
  }
  page.drawLine({
    start: { x: center - 180, y: y - 4 },
    end: { x: center + 180, y: y - 4 },
    thickness: 1,
    color: COLOR.gold,
  });
  y -= ruleGap - bodyFit.size;
  for (const line of bodyFit.lines) {
    y -= bodyFit.size;
    pdf.textCentered(line, center, y, { ...bodyStyle, size: bodyFit.size });
    y -= 7;
  }

  // Bottom left: the issue date and the serial.
  const label: TextStyle = { size: 9, color: COLOR.muted };
  const value: TextStyle = { size: 11, bold: true, color: COLOR.ink };
  const left = 60;
  pdf.text(t.issuedOn, left, 124, label);
  pdf.text(date, left, 110, value);
  pdf.text(t.serial, left, 88, label);
  pdf.text(input.serial, left, 74, value);

  // Bottom right: the QR code with the code under it; the link it holds runs along the bottom edge.
  const qrSize = 84;
  const qrX = W - 56 - qrSize;
  drawQr(page, input.verifyUrl, qrX, 60, qrSize, COLOR.ink);
  pdf.textCentered(`${t.code}: ${input.verificationCode}`, qrX + qrSize / 2, 48, {
    size: 8,
    bold: true,
    color: COLOR.ink,
  });
  const linkStyle: TextStyle = { size: 8.5, color: COLOR.muted };
  const link = `${t.verify}: ${input.verifyUrl}`;
  pdf.textCentered(link, (230 + qrX - 12) / 2, 40, {
    ...linkStyle,
    size: pdf.fitSize(link, qrX - 12 - 230, linkStyle, 6),
  });

  // The signatories, centred between the two corner blocks.
  const signatories = texts.signatories.slice(0, SIGNATORIES_MAX);
  if (signatories.length) {
    const from = 230;
    const to = qrX - 16;
    const slot = (to - from) / signatories.length;
    const images = await Promise.all(signatories.map((s) => embedImage(pdf, s.image)));
    signatories.forEach((s, i) => {
      const cx = from + slot * (i + 0.5);
      const box = { width: Math.min(slot - 16, 130), height: 40 };
      const image = images[i];
      if (image) {
        const scale = Math.min(box.width / image.width, box.height / image.height);
        const w = image.width * scale;
        const h = image.height * scale;
        page.drawImage(image, { x: cx - w / 2, y: 112, width: w, height: h });
      }
      page.drawLine({
        start: { x: cx - box.width / 2, y: 108 },
        end: { x: cx + box.width / 2, y: 108 },
        thickness: 0.75,
        color: COLOR.muted,
      });
      const nameFitS = pdf.fitLines(s.name, slot - 12, { size: 10.5, bold: true }, 2, 7);
      let sy = 94;
      for (const line of nameFitS.lines) {
        pdf.textCentered(line, cx, sy, { size: nameFitS.size, bold: true, color: COLOR.ink });
        sy -= nameFitS.size + 2;
      }
      const titleFitS = pdf.fitLines(s.title, slot - 12, { size: 9 }, 2, 6.5);
      for (const line of titleFitS.lines) {
        pdf.textCentered(line, cx, sy - 1, { size: titleFitS.size, color: COLOR.muted });
        sy -= titleFitS.size + 2;
      }
    });
  }

  return pdf.save();
}

async function embedImage(
  pdf: ShapedPdf,
  image: CertificatePdfSignatory['image'],
): Promise<PDFImage | null> {
  if (!image) return null;
  // A copy with its own buffer: pdf-lib 1.17.1's JPEG reader builds its DataView over the whole underlying buffer and
  // ignores byteOffset, so a Buffer cut from Node's shared pool (or a Prisma bytea) would be read from the wrong place.
  const bytes = new Uint8Array(image.data);
  return image.contentType === 'image/png' ? pdf.doc.embedPng(bytes) : pdf.doc.embedJpg(bytes);
}

/** The body at the largest size (14 pt down to 9) whose wrapped lines fit `room` points of height. */
function fitBody(
  pdf: ShapedPdf,
  text: string,
  width: number,
  style: TextStyle,
  room: number,
): { lines: string[]; size: number } {
  for (let size = style.size; size >= 9; size -= 0.5) {
    const lines = pdf.wrap(text, width, { ...style, size });
    if (lines.length * (size + 7) <= room) return { lines, size };
  }
  return { lines: pdf.wrap(text, width, { ...style, size: 9 }), size: 9 };
}
