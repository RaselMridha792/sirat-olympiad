import { defineMessages } from '../messages.ts';

/** Student learning resources (/dashboard/resources). Titles, descriptions and links are data (plain text). */
export const resourcesMessages = defineMessages({
  en: {
    title: 'Learning Resources',
    subtitle: 'Courses, videos and guides the organisers picked for you.',
    kind: { course: 'Course', video: 'Video', document: 'Document', link: 'Link' },
    open: 'Open',
    /** Accessible name of the link: says where it goes and that it leaves the site. */
    openLabel: (title: string) => `Open "${title}" (opens a new tab on another website)`,
    external: 'Opens on another website.',
    empty: {
      title: 'No learning resources yet',
      description: 'When the organisers add courses or guides, they will appear here.',
    },
  },
  bn: {
    title: 'শেখার উপকরণ',
    subtitle: 'আয়োজকদের বাছাই করা কোর্স, ভিডিও ও গাইড।',
    kind: { course: 'কোর্স', video: 'ভিডিও', document: 'ডকুমেন্ট', link: 'লিংক' },
    open: 'খুলুন',
    openLabel: (title: string) => `"${title}" খুলুন (অন্য ওয়েবসাইটে নতুন ট্যাবে খুলবে)`,
    external: 'অন্য ওয়েবসাইটে খুলবে।',
    empty: {
      title: 'এখনো কোনো শেখার উপকরণ নেই',
      description: 'আয়োজকরা কোর্স বা গাইড যোগ করলে এখানে দেখা যাবে।',
    },
  },
});
