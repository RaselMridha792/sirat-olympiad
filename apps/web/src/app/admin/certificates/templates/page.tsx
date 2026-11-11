import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, FileBadge, Plus } from 'lucide-react';
import { CERTIFICATE_TYPES, type AdminCertificateTemplateRow } from '@sirat/shared';
import { Badge, buttonClasses, DataTable, EmptyState, LinkPagination, PageHeader } from '@sirat/ui';
import { getData } from '@/data';
import { hrefWith, parseEnum, parsePageQuery, totalPages, type SearchParams } from '@/data/query';
import { common } from '@/i18n/common';
import { formatDate, formatNumber } from '@/i18n/format';
import { certificateTemplatesMessages } from '@/i18n/messages/certificate-templates';
import { certificatesMessages } from '@/i18n/messages/certificates';
import { getMessages } from '@/i18n/server';
import { requireAccess } from '@/lib/session';

const PATH = '/admin/certificates/templates';
const PAGE_SIZE = 20;
/** Columns shown from md up; below it their facts sit in the first cell, and the link stays (core's rule). */
const WIDE = 'hidden md:table-cell';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages(certificateTemplatesMessages);
  return { title: m.list.title };
}

/**
 * Certificate templates (exam C1): one row per template, the version in use, a type filter. A template opens at its
 * latest version, where it is edited (a new version) or made active.
 */
export default async function CertificateTemplatesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireAccess(PATH);
  const params = await searchParams;
  const [{ locale, m }, { m: c }, { m: cm }, data] = await Promise.all([
    getMessages(certificateTemplatesMessages),
    getMessages(common),
    getMessages(certificatesMessages),
    getData(params),
  ]);
  const { page, pageSize } = parsePageQuery(params, PAGE_SIZE);
  const type = parseEnum(params.type, CERTIFICATE_TYPES);
  const list = await data.admin.listCertificateTemplates({ page, pageSize, type });
  const pages = totalPages(list.total, list.pageSize);
  const n = (value: number) => formatNumber(locale, value);
  const versionHref = (id: string) => `${PATH}/${encodeURIComponent(id)}`;
  const inUse = (r: AdminCertificateTemplateRow) =>
    r.active ? (
      <Link href={versionHref(r.active.id)} className="underline-offset-4 hover:underline">
        <Badge tone="success">{m.list.activeVersion(n(r.active.version))}</Badge>
      </Link>
    ) : (
      <Badge tone="neutral">{m.list.notActive}</Badge>
    );
  const filterClass = (on: boolean) =>
    on
      ? 'rounded-full border border-secondary bg-secondary px-3 py-1 text-sm font-semibold text-white'
      : 'rounded-full border border-line px-3 py-1 text-sm font-semibold text-ink hover:bg-page';

  return (
    <>
      <Link
        href="/admin/certificates"
        className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-secondary underline-offset-4 hover:underline"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        {m.list.back}
      </Link>
      <PageHeader
        title={m.list.title}
        subtitle={m.list.subtitle}
        actions={
          <Link href={hrefWith(`${PATH}/new`, { type })} className={buttonClasses()}>
            <span className="inline-flex items-center gap-2">
              <Plus size={16} aria-hidden="true" />
              {m.list.newTemplate}
            </span>
          </Link>
        }
      />
      <nav aria-label={m.list.filter} className="mb-4 flex flex-wrap gap-2">
        <Link href={PATH} aria-current={type ? undefined : 'page'} className={filterClass(!type)}>
          {m.list.all}
        </Link>
        {CERTIFICATE_TYPES.map((t) => (
          <Link
            key={t}
            href={hrefWith(PATH, { type: t })}
            aria-current={type === t ? 'page' : undefined}
            className={filterClass(type === t)}
          >
            {cm.types[t]}
          </Link>
        ))}
      </nav>
      {list.items.length === 0 ? (
        <EmptyState
          icon={<FileBadge aria-hidden="true" size={24} />}
          title={m.list.empty.title}
          description={type ? m.list.empty.filtered : m.list.empty.text}
        />
      ) : (
        <DataTable
          caption={m.list.table.caption}
          rows={list.items}
          rowKey={(r) => r.lineageId}
          columns={[
            {
              key: 'title',
              header: m.list.table.title,
              render: (r) => (
                <>
                  <span className="block font-semibold text-ink">
                    {locale === 'bn' ? r.latest.titleBn : r.latest.titleEn}
                  </span>
                  <span className="block text-xs text-ink-muted">
                    {formatDate(locale, r.latest.createdAt)}
                  </span>
                  {/* Below md the type, versions and in-use columns are hidden: they show here instead. */}
                  <span className="mt-2 block text-xs text-ink-muted md:hidden">
                    {cm.types[r.type]} · {m.list.table.versions}: {n(r.versions)}
                  </span>
                  <span className="mt-2 block md:hidden">{inUse(r)}</span>
                </>
              ),
            },
            {
              key: 'type',
              header: m.list.table.type,
              headerClassName: WIDE,
              className: `${WIDE} px-5 py-4 text-sm text-ink`,
              render: (r) => cm.types[r.type],
            },
            {
              key: 'versions',
              header: m.list.table.versions,
              headerClassName: WIDE,
              className: `${WIDE} px-5 py-4 text-sm tabular-nums text-ink`,
              render: (r) => n(r.versions),
            },
            {
              key: 'active',
              header: m.list.table.active,
              headerClassName: WIDE,
              className: `${WIDE} px-5 py-4 text-sm text-ink`,
              render: inUse,
            },
            {
              key: 'action',
              header: m.list.table.action,
              headerClassName: 'text-right',
              className: 'px-5 py-3 text-right',
              render: (r) => (
                <Link
                  href={versionHref(r.latest.id)}
                  className="text-sm font-semibold text-secondary underline-offset-4 hover:underline"
                >
                  {m.list.view}
                </Link>
              ),
            },
          ]}
        />
      )}
      <LinkPagination
        page={list.page}
        totalPages={pages}
        linkAs={Link}
        hrefFor={(p) => hrefWith(PATH, { type, page: p })}
        label={c.pagination.label}
        prevLabel={c.pagination.prev}
        nextLabel={c.pagination.next}
        summary={c.pagination.summary(n(list.page), n(pages))}
      />
    </>
  );
}
