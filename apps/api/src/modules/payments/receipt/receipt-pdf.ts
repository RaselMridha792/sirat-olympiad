import { SITE_NAME } from '@sirat/shared';
import { MARK_IMAGE, readAsset } from '../../pdf/pdf-assets';
import { PDF_COLORS as COLOR } from '../../pdf/pdf-colors';
import { A4, ShapedPdf, type TextStyle } from '../../pdf/shaped-pdf';
import { RECEIPT_PDF_TEXTS, type ReceiptPdfLocale } from './receipt-pdf.texts';

const TIME_ZONE = 'Asia/Dhaka';

const MARGIN = 48;
const WIDTH = A4.width - 2 * MARGIN;
const LABEL_WIDTH = 150;
const VALUE_X = MARGIN + LABEL_WIDTH + 16;
const VALUE_WIDTH = MARGIN + WIDTH - VALUE_X;

/** What a receipt prints: one paid payment of its owner (ReceiptReader reads it). */
export interface ReceiptPdfInput {
  name: string;
  invoiceNumber: string;
  /** PayStation's transaction ID; a paid payment has one, except one reconciled before it was known (never today). */
  trxId: string | null;
  amountMinor: number;
  /** The fee before a discount code; null on payments made before discount codes (amountMinor was the fee). */
  listAmountMinor: number | null;
  discountMinor: number;
  currency: string;
  paidAt: string;
  /** Not a live PayStation payment (sandbox, the fake server, demo data): the receipt says so in a box. */
  test: boolean;
}

/**
 * The receipt of one paid payment as an A4 PDF (S13): who paid, the invoice and PayStation's transaction ID, when,
 * and the amount with any discount. Never the participant ID, the email or the phone (receipt-pdf.texts.ts). A
 * payment that was not live says "test payment" in a box. Deterministic: the same payment gives the same bytes.
 * A change here or in the texts bumps RECEIPT_PDF_LAYOUT (receipt-pdf-queue.ts).
 */
export async function renderReceiptPdf(
  input: ReceiptPdfInput,
  locale: ReceiptPdfLocale,
): Promise<Uint8Array> {
  const t = RECEIPT_PDF_TEXTS[locale];
  const tag = locale === 'bn' ? 'bn-BD' : 'en-GB';
  const when = new Intl.DateTimeFormat(tag, {
    timeZone: TIME_ZONE,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(input.paidAt));
  const money = (minor: number) => {
    const amount = new Intl.NumberFormat(tag).format(minor / 100);
    return input.currency === 'BDT' ? `৳${amount}` : `${input.currency} ${amount}`;
  };

  const pdf = await ShapedPdf.create({
    title: `${t.title} ${input.invoiceNumber} | ${SITE_NAME[locale]}`,
    language: locale,
  });
  const page = pdf.addPage();
  /** Positions are measured from the top edge here; pdf-lib's y runs up from the bottom. */
  const top = (y: number) => A4.height - y;
  const rule = (y: number, thickness = 1) =>
    page.drawLine({
      start: { x: MARGIN, y: top(y) },
      end: { x: MARGIN + WIDTH, y: top(y) },
      thickness,
      color: COLOR.line,
    });

  // Header: the mark, the programme's name, the title, and "Paid" as a badge.
  const mark = await pdf.doc.embedPng(readAsset('images', MARK_IMAGE));
  page.drawImage(mark, { x: MARGIN, y: top(MARGIN + 54), width: 54, height: 54 });
  const badge: TextStyle = { size: 11, bold: true, color: COLOR.primaryStrong };
  const badgeWidth = pdf.measure(t.paid, badge) + 24;
  page.drawRectangle({
    x: MARGIN + WIDTH - badgeWidth,
    y: top(MARGIN + 26),
    width: badgeWidth,
    height: 24,
    color: COLOR.primarySoft,
  });
  pdf.text(t.paid, MARGIN + WIDTH - badgeWidth + 12, top(MARGIN + 17.5), badge);
  const nameX = MARGIN + 68;
  const nameWidth = WIDTH - 68 - badgeWidth - 12;
  const siteStyle: TextStyle = { size: 12, bold: true, color: COLOR.primaryStrong };
  const site = SITE_NAME[locale];
  pdf.text(site, nameX, top(MARGIN + 18), {
    ...siteStyle,
    size: pdf.fitSize(site, nameWidth, siteStyle, 8),
  });
  pdf.text(t.title, nameX, top(MARGIN + 46), { size: 22, bold: true, color: COLOR.ink });

  let y = MARGIN + 72;
  rule(y);
  y += 20;

  // A payment that was not live: said first, in a box.
  if (input.test) {
    const testStyle: TextStyle = { size: 10.5, bold: true, color: COLOR.warningStrong };
    const lines = pdf.wrap(t.test, WIDTH - 32, testStyle);
    const height = 20 + lines.length * 15;
    page.drawRectangle({
      x: MARGIN,
      y: top(y + height),
      width: WIDTH,
      height,
      color: COLOR.warningSoft,
    });
    let line = y + 19;
    for (const text of lines) {
      pdf.text(text, MARGIN + 16, top(line), testStyle);
      line += 15;
    }
    y += height + 20;
  }

  // The payment's details, one to a row: the label on the left, the value beside it.
  const labelStyle: TextStyle = { size: 10, color: COLOR.muted };
  const valueStyle: TextStyle = { size: 12, bold: true, color: COLOR.ink };
  const rows: Array<{ label: string; value: string }> = [
    { label: t.fields.name, value: input.name },
    { label: t.fields.invoice, value: input.invoiceNumber },
    { label: t.fields.trx, value: input.trxId ?? t.notProvided },
    { label: t.fields.paidAt, value: when },
    { label: t.fields.method, value: t.method },
  ];
  for (const row of rows) {
    // A long name wraps (at most 3 lines, then it shrinks to fit them).
    const fit = pdf.fitLines(row.value, VALUE_WIDTH, valueStyle, 3);
    pdf.text(row.label, MARGIN, top(y + 14), labelStyle);
    let at = y;
    for (const text of fit.lines) {
      at += fit.size + 4;
      pdf.text(text, VALUE_X, top(at), { ...valueStyle, size: fit.size });
    }
    y = Math.max(at, y + 16) + 12;
    rule(y, 0.5);
    y += 6;
  }
  y += 18;

  // The amount: the fee and any discount, then what was paid.
  const sumStyle: TextStyle = { size: 11, color: COLOR.ink };
  const sums: Array<{ label: string; value: string }> = [];
  if (input.discountMinor > 0) {
    sums.push({
      label: t.fields.fee,
      value: money(input.listAmountMinor ?? input.amountMinor + input.discountMinor),
    });
    sums.push({ label: t.fields.discount, value: `− ${money(input.discountMinor)}` });
  }
  const boxHeight = 24 + sums.length * 20 + 34;
  page.drawRectangle({
    x: MARGIN,
    y: top(y + boxHeight),
    width: WIDTH,
    height: boxHeight,
    color: COLOR.primarySoft,
    borderColor: COLOR.primary,
    borderWidth: 1,
  });
  let at = y + 26;
  for (const sum of sums) {
    pdf.text(sum.label, MARGIN + 16, top(at), sumStyle);
    pdf.textRight(sum.value, MARGIN + WIDTH - 16, top(at), sumStyle);
    at += 20;
  }
  const totalStyle: TextStyle = { size: 16, bold: true, color: COLOR.primaryStrong };
  pdf.text(t.fields.amount, MARGIN + 16, top(at + 8), totalStyle);
  pdf.textRight(money(input.amountMinor), MARGIN + WIDTH - 16, top(at + 8), totalStyle);
  y += boxHeight + 24;

  // What to do with it.
  const noteStyle: TextStyle = { size: 10.5, color: COLOR.ink };
  for (const text of pdf.wrap(t.keep, WIDTH, noteStyle)) {
    pdf.text(text, MARGIN, top(y), noteStyle);
    y += 15;
  }
  pdf.text(t.madeBy, MARGIN, top(y + 4), { size: 9.5, color: COLOR.muted });

  // Footer: the programme's name.
  const footerY = A4.height - MARGIN + 14;
  rule(footerY - 14, 0.5);
  pdf.text(site, MARGIN, top(footerY), { size: 9, color: COLOR.muted });

  return pdf.save();
}
