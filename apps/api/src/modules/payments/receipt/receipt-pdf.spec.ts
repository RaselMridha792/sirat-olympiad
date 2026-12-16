import { actualTexts } from '../../pdf/pdf-inspect';
import { type ReceiptPdfInput, renderReceiptPdf } from './receipt-pdf';
import { receiptPdfVersion } from './receipt-pdf-queue';
import { RECEIPT_PDF_TEXTS } from './receipt-pdf.texts';

const base: ReceiptPdfInput = {
  name: 'Nusrat Jahan',
  invoiceNumber: 'TV2612051A2B3C4D5E',
  trxId: 'TRX7Q2K9M4',
  amountMinor: 50_000,
  listAmountMinor: 50_000,
  discountMinor: 0,
  currency: 'BDT',
  paidAt: '2026-12-05T08:30:00Z',
  test: false,
};

const textOf = async (input: ReceiptPdfInput, locale: 'bn' | 'en') =>
  actualTexts(await renderReceiptPdf(input, locale)).join('');

describe('the payment receipt PDF', () => {
  it('prints who paid, the invoice, the transaction ID, when (Dhaka time) and the amount', async () => {
    const text = await textOf(base, 'en');
    for (const part of [
      'Payment receipt',
      'Paid',
      'Nusrat Jahan',
      'TV2612051A2B3C4D5E',
      'TRX7Q2K9M4',
      '5 December 2026',
      '14:30', // 08:30 UTC is 14:30 in Dhaka
      '৳500',
      RECEIPT_PDF_TEXTS.en.keep,
    ])
      expect(text).toContain(part);
    // No discount: no fee and discount lines, and no test box for a live payment.
    expect(text).not.toContain(RECEIPT_PDF_TEXTS.en.fields.discount);
    expect(text).not.toContain('TEST PAYMENT');
    expect(text).not.toContain('@');
  });

  it('shows the fee and the discount when a code took something off', async () => {
    const text = await textOf(
      { ...base, amountMinor: 40_000, listAmountMinor: 50_000, discountMinor: 10_000 },
      'en',
    );
    expect(text).toContain(RECEIPT_PDF_TEXTS.en.fields.fee);
    expect(text).toContain('৳500');
    expect(text).toContain('− ৳100');
    expect(text).toContain('৳400');
  });

  it('says "test payment" for a payment that was not live, and writes Bangla with Bangla digits', async () => {
    const text = await textOf({ ...base, test: true }, 'bn');
    // The box's text wraps and the extracted lines join without a space: its start is enough.
    expect(text).toContain('টেস্ট পেমেন্ট:');
    expect(text).toContain(RECEIPT_PDF_TEXTS.bn.title);
    expect(text).toContain('৫ ডিসেম্বর, ২০২৬');
    expect(text).toContain('৳৫০০');
  });

  it('prints "not provided" for a paid payment without a transaction ID', async () => {
    expect(await textOf({ ...base, trxId: null }, 'en')).toContain(
      RECEIPT_PDF_TEXTS.en.notProvided,
    );
  });

  it('gives the same bytes for the same payment', async () => {
    const a = await renderReceiptPdf(base, 'bn');
    const b = await renderReceiptPdf(base, 'bn');
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });

  it("changes the file's version with anything printed and with the language", () => {
    const v = receiptPdfVersion(base, 'en');
    expect(receiptPdfVersion({ ...base }, 'en')).toBe(v);
    expect(receiptPdfVersion({ ...base, name: 'Another Name' }, 'en')).not.toBe(v);
    expect(receiptPdfVersion({ ...base, test: true }, 'en')).not.toBe(v);
    expect(receiptPdfVersion(base, 'bn')).not.toBe(v);
  });
});
