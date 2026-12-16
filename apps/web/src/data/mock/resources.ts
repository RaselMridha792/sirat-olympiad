import type { AdminLearningResource, Category, LearningResource } from '@sirat/shared';

/*
 * Demo learning resources for the dev-only mock (S16). Fixed rows, in the API's order (position, then oldest first);
 * the links point at example.org, never at a real course.
 */

const at = '2026-11-20T04:00:00.000Z';
const row = (
  n: number,
  title: string,
  kind: AdminLearningResource['kind'],
  category: Category | null,
  position: number,
  description: string | null,
  archived = false,
): AdminLearningResource => ({
  id: `res-${n}`,
  title,
  description,
  url: `https://learn.example.org/sirat/${n}`,
  kind,
  category,
  position,
  status: archived ? 'archived' : 'live',
  archivedAt: archived ? '2026-11-25T04:00:00.000Z' : null,
  createdAt: at,
  updatedAt: archived ? '2026-11-25T04:00:00.000Z' : at,
  authorName: 'Demo Admin',
});

export const MOCK_RESOURCES: readonly AdminLearningResource[] = [
  row(
    1,
    'How the olympiad works: a short video guide',
    'video',
    null,
    0,
    'Ten minutes on the rounds, the exam and the rules.',
  ),
  row(
    2,
    'Leadership basics for young leaders',
    'course',
    'activist',
    10,
    'A free online course. Round 1 questions draw on its topics.',
  ),
  row(
    3,
    'Teamwork and communication',
    'course',
    'ambassador',
    10,
    'A free online course for the Ambassador category.',
  ),
  row(
    4,
    'Public policy and leadership',
    'course',
    'achiever',
    10,
    'A free online course for the Achiever category.',
  ),
  row(5, 'Exam rules (PDF)', 'document', null, 20, null),
  row(6, "Last year's practice set", 'link', null, 30, 'Kept for the record.', true),
];

/** What a student of `category` sees: live rows for everyone or their category, picked like the API's answer. */
export function studentResources(category: Category | null): LearningResource[] {
  return MOCK_RESOURCES.filter(
    (r) => r.status === 'live' && (r.category === null || r.category === category),
  ).map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    url: r.url,
    kind: r.kind,
  }));
}
