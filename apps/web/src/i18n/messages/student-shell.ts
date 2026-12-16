import { defineMessages } from '../messages.ts';

/** Student dashboard frame: brand, navy top bar, sidebar links and the user chip. */
export const studentShellMessages = defineMessages({
  en: {
    // The brand stays in Latin script in both languages (it is a name).
    brand: 'Sirat Olympiad',
    topbarTitle: 'Dashboard',
    nav: {
      home: 'Dashboard',
      admitCard: 'Admit card',
      profile: 'My Profile',
      exams: 'My Exams',
      leaderboard: 'Leaderboard',
      announcements: 'Announcements',
      resources: 'Learning Resources',
      ambassador: 'Ambassador Panel',
      book: 'Free Book',
      round: 'My Round',
      certificates: 'Certificates',
      payments: 'My Payments',
      team: 'My Team',
    },
    /** Accessible name of the top-bar chip; starts with the visible text (the name). */
    userChip: (name: string) => `${name} — my profile`,
  },
  bn: {
    brand: 'Sirat Olympiad',
    topbarTitle: 'ড্যাশবোর্ড',
    nav: {
      home: 'ড্যাশবোর্ড',
      admitCard: 'প্রবেশপত্র',
      profile: 'আমার প্রোফাইল',
      exams: 'আমার পরীক্ষা',
      leaderboard: 'লিডারবোর্ড',
      announcements: 'ঘোষণা',
      resources: 'শেখার উপকরণ',
      ambassador: 'অ্যাম্বাসেডর প্যানেল',
      book: 'ফ্রি বই',
      round: 'আমার রাউন্ড',
      certificates: 'সার্টিফিকেট',
      payments: 'আমার পেমেন্ট',
      team: 'আমার টিম',
    },
    userChip: (name: string) => `${name} — আমার প্রোফাইল`,
  },
});
