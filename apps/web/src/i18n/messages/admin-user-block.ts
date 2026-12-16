import { defineMessages } from '../messages.ts';

/** Block and unblock in the account's detail dialog on /admin/users (06-API "Admin students list", block). */
export const adminUserBlockMessages = defineMessages({
  en: {
    block: {
      button: 'Block account',
      title: 'Block this account',
      intro:
        'The account is signed out everywhere at once and cannot sign in, take an exam or use the dashboard until it is unblocked. Its data stays. Your reason is kept in the audit log.',
      submit: 'Block',
      pending: 'Blocking…',
      done: (sessions: number) =>
        `The account is blocked. ${sessions === 1 ? '1 session was' : `${sessions} sessions were`} ended.`,
      unchanged: 'The account was already blocked.',
    },
    unblock: {
      button: 'Unblock account',
      title: 'Unblock this account',
      intro: 'The account can sign in again. Your reason is kept in the audit log.',
      submit: 'Unblock',
      pending: 'Unblocking…',
      done: 'The account is unblocked.',
      unchanged: 'The account was not blocked.',
    },
    reason: 'Reason',
    cancel: 'Cancel',
    errors: {
      reason: 'Write a reason of 3 to 200 characters.',
      self: 'You cannot block your own account.',
      adminTarget: 'An admin account cannot be blocked here. The operator removes an admin.',
      notFound: 'This account no longer exists.',
      failed: 'Nothing was changed. Try again.',
    },
  },
  bn: {
    block: {
      button: 'অ্যাকাউন্ট ব্লক করুন',
      title: 'এই অ্যাকাউন্টটি ব্লক করুন',
      intro:
        'অ্যাকাউন্টটি সঙ্গে সঙ্গে সব ডিভাইস থেকে লগআউট হবে, আর আনব্লক না করা পর্যন্ত লগইন, পরীক্ষা বা ড্যাশবোর্ড ব্যবহার করতে পারবে না। তথ্য মুছে যাবে না। আপনার কারণটি অডিট লগে থাকবে।',
      submit: 'ব্লক করুন',
      pending: 'ব্লক করা হচ্ছে…',
      done: (sessions: number) =>
        `অ্যাকাউন্টটি ব্লক করা হয়েছে। ${sessions}টি সেশন বন্ধ করা হয়েছে।`,
      unchanged: 'অ্যাকাউন্টটি আগে থেকেই ব্লক করা ছিল।',
    },
    unblock: {
      button: 'অ্যাকাউন্ট আনব্লক করুন',
      title: 'এই অ্যাকাউন্টটি আনব্লক করুন',
      intro: 'অ্যাকাউন্টটি আবার লগইন করতে পারবে। আপনার কারণটি অডিট লগে থাকবে।',
      submit: 'আনব্লক করুন',
      pending: 'আনব্লক করা হচ্ছে…',
      done: 'অ্যাকাউন্টটি আনব্লক করা হয়েছে।',
      unchanged: 'অ্যাকাউন্টটি ব্লক করা ছিল না।',
    },
    reason: 'কারণ',
    cancel: 'বাতিল',
    errors: {
      reason: '৩ থেকে ২০০ অক্ষরের মধ্যে একটি কারণ লিখুন।',
      self: 'নিজের অ্যাকাউন্ট ব্লক করা যায় না।',
      adminTarget: 'অ্যাডমিন অ্যাকাউন্ট এখান থেকে ব্লক করা যায় না। অপারেটর অ্যাডমিন সরিয়ে দেন।',
      notFound: 'এই অ্যাকাউন্টটি আর নেই।',
      failed: 'কিছুই বদলানো হয়নি। আবার চেষ্টা করুন।',
    },
  },
});
