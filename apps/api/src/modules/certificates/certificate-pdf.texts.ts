import type { CertificateType } from '@sirat/shared';

export type CertificatePdfLocale = 'bn' | 'en';

export interface CertificatePdfTexts {
  /**
   * The built-in title and body per type, for a certificate issued while no template was active (template_id NULL;
   * the lead, 2026-11-11). Same placeholders as a template ({round}, {date}); no {name}, which prints on its own line.
   */
  defaults: Record<CertificateType, { title: string; body: string }>;
  issuedOn: string;
  serial: string;
  verify: string;
  code: string;
  demo: string;
}

/** The certificate PDF's fixed texts (core C2). A template's own title and body replace `defaults`. */
export const CERTIFICATE_PDF_TEXTS: Record<CertificatePdfLocale, CertificatePdfTexts> = {
  en: {
    defaults: {
      participation: {
        title: 'Certificate of Participation',
        body: 'For taking part in {round} of the International Sirat Olympiad.',
      },
      promotion: {
        title: 'Certificate of Achievement',
        body: 'For qualifying from {round} to the next round of the International Sirat Olympiad.',
      },
      winner: {
        title: 'Certificate of Excellence',
        body: 'For winning in {round} of the International Sirat Olympiad.',
      },
    },
    issuedOn: 'Issued on',
    serial: 'Certificate no.',
    verify: 'Scan or visit to check this certificate',
    code: 'Code',
    demo: 'DEMO – not a real award',
  },
  bn: {
    defaults: {
      participation: {
        title: 'অংশগ্রহণ সনদ',
        body: 'ইন্টারন্যাশনাল সিরাত অলিম্পিয়াডের {round}-এ অংশগ্রহণের জন্য।',
      },
      promotion: {
        title: 'কৃতিত্ব সনদ',
        body: 'ইন্টারন্যাশনাল সিরাত অলিম্পিয়াডের {round} থেকে পরবর্তী পর্বে উত্তীর্ণ হওয়ার জন্য।',
      },
      winner: {
        title: 'শ্রেষ্ঠত্ব সনদ',
        body: 'ইন্টারন্যাশনাল সিরাত অলিম্পিয়াডের {round}-এ বিজয়ী হওয়ার জন্য।',
      },
    },
    issuedOn: 'প্রদানের তারিখ',
    serial: 'সনদ নম্বর',
    verify: 'সনদটি যাচাই করতে স্ক্যান করুন বা দেখুন',
    code: 'কোড',
    demo: 'ডেমো – আসল পুরস্কার নয়',
  },
};
