import type { Metadata } from 'next';
import Link from 'next/link';
import { ExternalLink, Library } from 'lucide-react';
import { RESOURCE_STATUSES } from '@sirat/shared';
import { Badge, DataTable, EmptyState, LinkPagination, PageHeader, Tabs } from '@sirat/ui';
import { ResourceEditor } from '@/components/admin/ResourceEditor';
import { ResourceStateButton } from '@/components/admin/ResourceStateButton';
import { getData } from '@/data';
import { hrefWith, parseEnum, parsePageQuery, totalPages, type SearchParams } from '@/data/query';
import { common } from '@/i18n/common';
import { formatNumber } from '@/i18n/format';
import { adminResourcesMessages } from '@/i18n/messages/admin-resources';
import { getMessages } from '@/i18n/server';
import { requireAccess } from '@/lib/session';

const PATH = '/admin/resources';
const PAGE_SIZE = 20;

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages(adminResourcesMessages);
  return { title: m.title };
}

/**
 * Learning resources (S16; old dashboard/mycourses had one hard-coded course per category): the links students see on
 * /dashboard/resources, live first in the students' order, paged on the server. Adding, editing, archiving and
 * restoring go from the browser through lib/api.ts, each with the version the admin saw (409 stale otherwise) and an
 * audit row. Admins only.
 */
export default async function AdminResourcesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireAccess('/admin/resources');
  const params = await searchParams;
  const [{ locale, m }, { m: c }, data] = await Promise.all([
    getMessages(adminResourcesMessages),
    getMessages(common),
    getData(params),
  ]);
  const { page, pageSize } = parsePageQuery(params, PAGE_SIZE);
  const status = parseEnum(params.status, RESOURCE_STATUSES);
  const list = await data.admin.listResources({ page, pageSize, status });
  const pages = totalPages(list.total, list.pageSize);
  const tabs = [
    { key: 'all', label: m.tabs.all, href: PATH },
    ...RESOURCE_STATUSES.map((s) => ({
      key: s,
      label: m.tabs[s],
      href: hrefWith(PATH, { status: s }),
    })),
  ];

  return (
    <>
      <PageHeader
        title={m.title}
        subtitle={m.count(formatNumber(locale, list.total), list.total)}
        actions={<ResourceEditor locale={locale} categoryLabels={c.categories} />}
      />
      <div className="mb-4">
        <Tabs items={tabs} activeKey={status ?? 'all'} label={m.tabs.label} linkAs={Link} />
      </div>

      {list.items.length === 0 ? (
        <EmptyState
          icon={<Library size={26} />}
          title={m.empty.title}
          description={status ? m.empty.filtered : m.empty.text}
        />
      ) : (
        <DataTable
          caption={m.table.caption}
          rows={list.items}
          rowKey={(item) => item.id}
          columns={[
            {
              key: 'details',
              header: m.table.details,
              className: 'min-w-72 px-5 py-4 align-top text-sm text-ink',
              render: (item) => (
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-base font-bold text-ink">{item.title}</p>
                    <Badge tone="info">{m.kind[item.kind]}</Badge>
                  </div>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex max-w-full items-center gap-1 break-all text-sm text-secondary underline-offset-2 hover:underline"
                  >
                    {item.url}
                    <ExternalLink aria-hidden="true" size={14} className="shrink-0" />
                  </a>
                  {item.description ? (
                    <p className="mt-1 whitespace-pre-line break-words text-sm text-ink-muted">
                      {item.description}
                    </p>
                  ) : null}
                  {item.authorName ? (
                    <p className="mt-2 text-xs text-ink-faint">{m.by(item.authorName)}</p>
                  ) : null}
                </div>
              ),
            },
            {
              key: 'audience',
              header: m.table.audience,
              className: 'whitespace-nowrap px-5 py-4 align-top text-sm text-ink',
              render: (item) => (item.category ? c.categories[item.category] : m.everyone),
            },
            {
              key: 'position',
              header: m.table.position,
              className: 'whitespace-nowrap px-5 py-4 align-top text-sm font-medium text-ink',
              render: (item) => formatNumber(locale, item.position),
            },
            {
              key: 'status',
              header: m.table.status,
              className: 'px-5 py-4 align-top',
              render: (item) => (
                <Badge tone={item.status === 'live' ? 'success' : 'neutral'}>
                  {m.status[item.status]}
                </Badge>
              ),
            },
            {
              key: 'actions',
              header: m.table.actions,
              headerClassName: 'text-right',
              className: 'px-5 py-3 text-right align-top',
              render: (item) => (
                <div className="flex justify-end gap-1">
                  {item.status === 'live' ? (
                    <ResourceEditor
                      locale={locale}
                      categoryLabels={c.categories}
                      resource={{
                        id: item.id,
                        title: item.title,
                        description: item.description,
                        url: item.url,
                        kind: item.kind,
                        category: item.category,
                        position: item.position,
                        updatedAt: item.updatedAt,
                      }}
                    />
                  ) : null}
                  <ResourceStateButton
                    locale={locale}
                    id={item.id}
                    updatedAt={item.updatedAt}
                    archived={item.status === 'archived'}
                  />
                </div>
              ),
            },
          ]}
        />
      )}

      <LinkPagination
        page={list.page}
        totalPages={pages}
        linkAs={Link}
        hrefFor={(target) => hrefWith(PATH, { page: target, status })}
        label={c.pagination.label}
        prevLabel={c.pagination.prev}
        nextLabel={c.pagination.next}
        summary={c.pagination.summary(formatNumber(locale, list.page), formatNumber(locale, pages))}
      />
    </>
  );
}
