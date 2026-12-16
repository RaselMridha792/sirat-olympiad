import type { Metadata } from 'next';
import Link from 'next/link';
import { Receipt } from 'lucide-react';
import { Badge, Card, DetailList, EmptyState, LinkPagination, PageHeader } from '@sirat/ui';
import { DownloadReceiptPdf } from '@/components/payments/DownloadReceiptPdf';
import { paymentStatusTone } from '@/components/status';
import { getData } from '@/data';
import { hrefWith, parsePageQuery, totalPages, type SearchParams } from '@/data/query';
import { common } from '@/i18n/common';
import { formatDateTime, formatNumber } from '@/i18n/format';
import { myPaymentsMessages } from '@/i18n/messages/my-payments';
import { getMessages } from '@/i18n/server';
import { requireAccess } from '@/lib/session';

const PAGE_SIZE = 10;

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages(myPaymentsMessages);
  return { title: m.title };
}

/**
 * The student's payments (S13; payments' GET /payments/mine): each with its real status from the payment row (never
 * assumed "paid", the old site's bug), and a receipt PDF for a paid one. A payment carries the account only once it
 * is paid (pay-then-register), so this is usually one paid payment. Nothing here starts or changes a payment.
 */
export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireAccess('/dashboard/payments');
  const params = await searchParams;
  const [{ locale, m }, { m: c }, data] = await Promise.all([
    getMessages(myPaymentsMessages),
    getMessages(common),
    getData(params),
  ]);
  const list = await data.student.listMyPayments(parsePageQuery(params, PAGE_SIZE));
  const pages = totalPages(list.total, list.pageSize);

  return (
    <>
      <PageHeader title={m.title} subtitle={m.subtitle} />
      {list.items.length === 0 ? (
        <EmptyState
          icon={<Receipt aria-hidden="true" size={24} />}
          title={m.empty.title}
          description={m.empty.text}
        />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {list.items.map((p) => (
            <li key={p.id}>
              <Card className="flex h-full flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-mono text-base font-bold text-ink">{p.invoiceNumber}</h2>
                  <Badge tone={paymentStatusTone[p.status]}>{c.paymentStatus[p.status]}</Badge>
                </div>
                <DetailList
                  items={[
                    {
                      label: m.amount,
                      value: `${formatNumber(locale, p.amountMinor / 100)} ${p.currency}`,
                    },
                    { label: m.started, value: formatDateTime(locale, p.createdAt) },
                    ...(p.paidAt
                      ? [{ label: m.paidOn, value: formatDateTime(locale, p.paidAt) }]
                      : []),
                  ]}
                />
                {p.status === 'paid' ? (
                  <div className="mt-auto">
                    <DownloadReceiptPdf
                      paymentId={p.id}
                      invoiceNumber={p.invoiceNumber}
                      locale={locale}
                      labels={m.receipt}
                    />
                  </div>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
      <LinkPagination
        page={list.page}
        totalPages={pages}
        linkAs={Link}
        hrefFor={(page) => hrefWith('/dashboard/payments', { page })}
        label={c.pagination.label}
        prevLabel={c.pagination.prev}
        nextLabel={c.pagination.next}
        summary={c.pagination.summary(formatNumber(locale, list.page), formatNumber(locale, pages))}
      />
      <p className="mt-6 text-sm text-ink-muted">{m.stuck}</p>
    </>
  );
}
