import type { AdmitCardPdfLocale } from '@sirat/shared';

export type ReceiptPdfLocale = AdmitCardPdfLocale;

export interface ReceiptPdfTexts {
  title: string;
  paid: string;
  fields: Record<
    'name' | 'invoice' | 'trx' | 'paidAt' | 'fee' | 'discount' | 'amount' | 'method',
    string
  >;
  method: string;
  notProvided: string;
  test: string;
  keep: string;
  madeBy: string;
}

/**
 * The payment receipt PDF's texts (S13). The words follow the web's (common.ts paymentStatus, the dashboard's
 * "Invoice"). The receipt never prints the participant ID, the email or the phone: it is the kind of paper people
 * forward, and the ID with the email is a login.
 */
export const RECEIPT_PDF_TEXTS: Record<ReceiptPdfLocale, ReceiptPdfTexts> = {
  en: {
    title: 'Payment receipt',
    paid: 'Paid',
    fields: {
      name: 'Name',
      invoice: 'Invoice number',
      trx: 'Transaction ID',
      paidAt: 'Paid on',
      fee: 'Registration fee',
      discount: 'Discount',
      amount: 'Amount paid',
      method: 'Paid through',
    },
    method: 'PayStation (online)',
    notProvided: 'Not provided',
    test: 'TEST PAYMENT: made on the payment test system. No money was taken, and this is not a receipt for a real payment.',
    keep: 'Keep this receipt. If you write to us about this payment, give its invoice number.',
    madeBy: 'Made by the website from the payment record.',
  },
  bn: {
    title: 'পেমেন্ট রসিদ',
    paid: 'পরিশোধিত',
    fields: {
      name: 'নাম',
      invoice: 'ইনভয়েস নম্বর',
      trx: 'ট্রানজেকশন আইডি',
      paidAt: 'পরিশোধের সময়',
      fee: 'রেজিস্ট্রেশন ফি',
      discount: 'ছাড়',
      amount: 'পরিশোধিত অর্থ',
      method: 'পরিশোধের মাধ্যম',
    },
    method: 'PayStation (অনলাইন)',
    notProvided: 'দেওয়া হয়নি',
    test: 'টেস্ট পেমেন্ট: পেমেন্টের টেস্ট সিস্টেমে করা। কোনো টাকা কাটা হয়নি, এটি আসল পেমেন্টের রসিদ নয়।',
    keep: 'এই রসিদটি রেখে দিন। এই পেমেন্ট নিয়ে আমাদের লিখলে এর ইনভয়েস নম্বরটি জানাবেন।',
    madeBy: 'ওয়েবসাইট পেমেন্টের রেকর্ড থেকে এই রসিদ তৈরি করেছে।',
  },
};
