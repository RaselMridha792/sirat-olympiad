import type { Metadata } from 'next';
import Link from 'next/link';
import {
  CirclePlay,
  ExternalLink,
  FileText,
  GraduationCap,
  Library,
  Link2,
  type LucideIcon,
} from 'lucide-react';
import type { ResourceKind } from '@sirat/shared';
import { Badge, buttonClasses, EmptyState, LinkPagination, PageHeader } from '@sirat/ui';
import { getData } from '@/data';
import { hrefWith, parsePageQuery, totalPages, type SearchParams } from '@/data/query';
import { common } from '@/i18n/common';
import { formatNumber } from '@/i18n/format';
import { resourcesMessages } from '@/i18n/messages/resources';
import { getMessages } from '@/i18n/server';
import { requireAccess } from '@/lib/session';

/*
 * Learning resources ("My Courses", S16; the old dashboard/mycourses page): the courses, videos and guides the admins
 * added for everyone or the student's category, in their order, paged on the server. The old page hard-coded one
 * course per category; here every link comes from the API (plain https only, checked by the API and again by the data
 * layer) and opens in a new tab without giving that site this page (rel="noopener noreferrer").
 */

const PAGE_SIZE = 20;

const KIND_ICON: Record<ResourceKind, LucideIcon> = {
  course: GraduationCap,
  video: CirclePlay,
  document: FileText,
  link: Link2,
};

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages(resourcesMessages);
  return { title: m.title };
}

export default async function ResourcesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireAccess('/dashboard/resources');
  const params = await searchParams;
  const [{ locale, m }, { m: c }, data] = await Promise.all([
    getMessages(resourcesMessages),
    getMessages(common),
    getData(params),
  ]);
  const list = await data.student.listResources(parsePageQuery(params, PAGE_SIZE));
  const pages = totalPages(list.total, list.pageSize);
  return (
    <>
      <div className="flex items-start gap-4">
        <span
          aria-hidden="true"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary-strong md:h-14 md:w-14"
        >
          <Library className="h-6 w-6 md:h-7 md:w-7" />
        </span>
        <div className="min-w-0 flex-1">
          <PageHeader title={m.title} subtitle={m.subtitle} />
        </div>
      </div>
      {list.items.length === 0 ? (
        <EmptyState
          icon={<Library className="h-7 w-7" />}
          title={m.empty.title}
          description={m.empty.description}
        />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 md:gap-6">
          {list.items.map((item) => {
            const Icon = KIND_ICON[item.kind];
            return (
              <li key={item.id}>
                <article className="flex h-full flex-col rounded-3xl border border-line bg-surface p-6 shadow-card">
                  <div className="mb-4 flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-secondary-soft text-secondary"
                    >
                      <Icon size={20} />
                    </span>
                    <Badge tone="info">{m.kind[item.kind]}</Badge>
                  </div>
                  <h2 className="mb-2 break-words text-lg font-bold text-ink">{item.title}</h2>
                  {item.description ? (
                    <p className="mb-4 whitespace-pre-line break-words text-sm leading-relaxed text-ink-muted">
                      {item.description}
                    </p>
                  ) : null}
                  <div className="mt-auto flex flex-wrap items-center gap-3 pt-2">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={m.openLabel(item.title)}
                      className={buttonClasses({ size: 'sm' })}
                    >
                      {m.open}
                      <ExternalLink aria-hidden="true" size={16} />
                    </a>
                    <span className="text-xs text-ink-faint">{m.external}</span>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}
      <LinkPagination
        page={list.page}
        totalPages={pages}
        linkAs={Link}
        hrefFor={(page) => hrefWith('/dashboard/resources', { page })}
        label={c.pagination.label}
        prevLabel={c.pagination.prev}
        nextLabel={c.pagination.next}
        summary={c.pagination.summary(formatNumber(locale, list.page), formatNumber(locale, pages))}
      />
    </>
  );
}
