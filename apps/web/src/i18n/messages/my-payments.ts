import { defineMessages } from '../messages.ts';

/** The student's payments and their receipts (S13). The status words are common.ts paymentStatus. */
export const myPaymentsMessages = defineMessages({
  en: {
    title: 'My payments',
    subtitle: 'Payments made for your registration, with their status as PayStation confirmed it.',
    empty: {
      title: 'No payments',
      text: 'Payments made for your registration appear here.',
    },
    invoice: 'Invoice',
    amount: 'Amount',
    started: 'Started',
    paidOn: 'Paid on',
    stuck:
      'If money was taken but a payment does not show as paid, please do not pay again: write to us with its invoice number.',
    receipt: {
      button: 'Download receipt',
      preparing: 'Preparing the receipt…',
      done: 'The receipt is saved to your downloads.',
      hint: 'A4 PDF, ready to print.',
      slow: 'The receipt is taking longer than usual. Try again in a minute.',
      failed: 'The receipt could not be made. Try again.',
    },
  },
  bn: {
    title: 'আমার পেমেন্ট',
    subtitle:
      'আপনার রেজিস্ট্রেশনের জন্য করা পেমেন্ট, PayStation যে অবস্থা নিশ্চিত করেছে সেই অনুযায়ী।',
    empty: {
      title: 'কোনো পেমেন্ট নেই',
      text: 'আপনার রেজিস্ট্রেশনের জন্য করা পেমেন্ট এখানে দেখা যাবে।',
    },
    invoice: 'ইনভয়েস',
    amount: 'পরিমাণ',
    started: 'শুরু',
    paidOn: 'পরিশোধ',
    stuck:
      'টাকা কেটে নেওয়া হলেও কোনো পেমেন্ট পরিশোধিত না দেখালে আবার পেমেন্ট করবেন না: এর ইনভয়েস নম্বর দিয়ে আমাদের লিখুন।',
    receipt: {
      button: 'রসিদ ডাউনলোড',
      preparing: 'রসিদ তৈরি হচ্ছে…',
      done: 'রসিদটি আপনার ডাউনলোডে সংরক্ষিত হয়েছে।',
      hint: 'A4 PDF, প্রিন্টের জন্য প্রস্তুত।',
      slow: 'রসিদ তৈরিতে স্বাভাবিকের চেয়ে বেশি সময় লাগছে। এক মিনিট পরে আবার চেষ্টা করুন।',
      failed: 'রসিদ তৈরি করা যায়নি। আবার চেষ্টা করুন।',
    },
  },
});
