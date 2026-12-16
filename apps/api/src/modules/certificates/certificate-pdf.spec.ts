import { create } from 'qrcode';
import { actualTexts } from '../pdf/pdf-inspect';
import { qrMatrix } from '../pdf/qr';
import {
  type CertificatePdfInput,
  fillCertificateText,
  renderCertificatePdf,
} from './certificate-pdf';
import { CERTIFICATE_PDF_TEXTS } from './certificate-pdf.texts';

/** A 1×1 baseline JPEG (header only matters: pdf-lib embeds JPEG bytes as they are). */
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  'base64',
);

const base: CertificatePdfInput = {
  type: 'participation',
  roundName: 'Round 1',
  name: 'Nusrat Jahan',
  issuedAt: '2026-12-05T06:00:00Z',
  serial: 'SLO-2026-000123',
  verificationCode: 'A1B2C3D4E5F6',
  verifyUrl: 'https://sirat.example.org/verify/A1B2C3D4E5F6',
  demo: false,
  template: null,
};

const textOf = async (input: CertificatePdfInput, locale: 'bn' | 'en') =>
  actualTexts(await renderCertificatePdf(input, locale)).join('');

describe('the certificate PDF', () => {
  it('prints the built-in default for a certificate issued without a template, with the verify link', async () => {
    const text = await textOf(base, 'en');
    expect(text).toContain('Certificate of Participation');
    expect(text).toContain('For taking part in Round 1 of the International Sirat Olympiad.');
    for (const part of ['Nusrat Jahan', 'SLO-2026-000123', 'A1B2C3D4E5F6', base.verifyUrl])
      expect(text).toContain(part);
    expect(text).not.toMatch(/[{}@]/);
    expect(text).not.toContain(CERTIFICATE_PDF_TEXTS.en.demo);
  });

  it("prints a template version's text with the placeholders filled, and its signatories", async () => {
    const text = await textOf(
      {
        ...base,
        type: 'winner',
        template: {
          title: 'Award for {round}',
          body: '{name} won {round} on {date}. Well done, {name}.',
          signatories: [
            { name: 'Dr. A. Rahman', title: 'Chair', image: null },
            {
              name: 'Ms. B. Akter',
              title: 'Jury',
              image: { contentType: 'image/jpeg', data: JPEG },
            },
          ],
        },
      },
      'en',
    );
    expect(text).toContain('Award for Round 1');
    expect(text).toContain('Nusrat Jahan won Round 1 on 5 December 2026. Well done, Nusrat Jahan.');
    for (const part of ['Dr. A. Rahman', 'Chair', 'Ms. B. Akter', 'Jury'])
      expect(text).toContain(part);
    expect(text).not.toContain('Certificate of Excellence'); // not the default
  });

  it('writes the date as the web does in Bangla (Bangla digits) and marks a demo certificate', async () => {
    const text = await textOf({ ...base, demo: true }, 'bn');
    expect(text).toContain('৫ ডিসেম্বর, ২০২৬');
    expect(text).toContain(CERTIFICATE_PDF_TEXTS.bn.demo);
    expect(text).toContain(CERTIFICATE_PDF_TEXTS.bn.defaults.participation.title);
  });

  it('gives the same bytes for the same certificate', async () => {
    const a = await renderCertificatePdf(base, 'bn');
    const b = await renderCertificatePdf(base, 'bn');
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });

  it('fills every placeholder occurrence and nothing else', () => {
    expect(
      fillCertificateText('{name} / {round} / {date} / {name} / {other}', {
        name: 'N',
        round: 'R',
        date: 'D',
      }),
    ).toBe('N / R / D / N / {other}');
    // A value that looks like a placeholder is printed as it is, never filled again.
    expect(fillCertificateText('{name}', { name: '{round}', round: 'R', date: 'D' })).toBe(
      '{round}',
    );
  });
});

describe('the QR code', () => {
  it("is qrcode's own symbol for the link, upright (the three finder patterns in their corners)", () => {
    const url = base.verifyUrl;
    const matrix = qrMatrix(url);
    const { modules } = create(url, { errorCorrectionLevel: 'M' });
    expect(matrix).toHaveLength(modules.size);
    matrix.forEach((row, r) =>
      row.forEach((dark, c) => expect(dark).toBe(Boolean(modules.get(r, c)))),
    );
    const n = matrix.length;
    const finder = (r0: number, c0: number) =>
      [0, 6].every((i) =>
        [0, 1, 2, 3, 4, 5, 6].every((j) => matrix[r0 + i]?.[c0 + j] && matrix[r0 + j]?.[c0 + i]),
      );
    expect([finder(0, 0), finder(0, n - 7), finder(n - 7, 0)]).toEqual([true, true, true]);
    // The fourth corner has none.
    expect(finder(n - 7, n - 7)).toBe(false);
  });
});
