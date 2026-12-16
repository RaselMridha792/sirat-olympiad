import type { Metadata } from 'next';
import Link from 'next/link';
import { CircleCheck, Megaphone, Percent, Send, Signpost } from 'lucide-react';
import type { TrafficSourceRow } from '@sirat/shared';
import { buttonClasses, Card, DataTable, EmptyState, Field, PageHeader, StatCard } from '@sirat/ui';
import { BarList, type BarListItem } from '@sirat/ui/charts';
import { CampaignLinkBuilder } from '@/components/admin/CampaignLinkBuilder';
import { trafficRange } from '@/components/admin/traffic-range';
import { getData } from '@/data';
import type { SearchParams } from '@/data/query';
import { formatDate, formatNumber } from '@/i18n/format';
import { adminTrafficMessages } from '@/i18n/messages/admin-traffic';
import { getMessages } from '@/i18n/server';
import { requireAccess } from '@/lib/session';

const PATH = '/admin/traffic-sources';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages(adminTrafficMessages);
  return { title: m.title };
}

/** Percent for display: whole numbers from 10 %, one decimal below so a small share never reads as 0. */
function percentOf(part: number, whole: number): number {
  const raw = (part / whole) * 100;
  return raw >= 10 ? Math.round(raw) : Math.round(raw * 10) / 10;
}

/**
 * Traffic sources (M11; old admin/traffic-sources): registrations started and completed per campaign link in a
 * Dhaka-day range (a GET form, works without JavaScript), the busiest first, and a builder for new campaign links.
 * Admins and managers, like the admin home's counts. Campaign values are data, normalised by the API and checked
 * again by the data layer; they are shown as plain text.
 */
export default async function AdminTrafficPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireAccess(PATH);
  const params = await searchParams;
  const [{ locale, m }, data] = await Promise.all([
    getMessages(adminTrafficMessages),
    getData(params),
  ]);
  const range = trafficRange(params);
  const report = await data.admin.getTrafficSources(range.query);
  const num = (n: number) => formatNumber(locale, n);
  const day = (date: string) => formatDate(locale, `${date}T06:00:00.000Z`); // midday in Dhaka: the right date
  const pct = (part: number, whole: number) =>
    whole > 0 ? `${num(percentOf(part, whole))}%` : m.none;
  const sourceName = (row: Pick<TrafficSourceRow, 'source'>) => row.source ?? m.noCampaign;
  const noCampaign = report.sources.find((s) => s.source === null)?.registered ?? 0;
  const empty = report.started === 0 && report.registered === 0;

  const bars: BarListItem[] = report.sources
    .filter((s) => s.registered > 0)
    .slice(0, 8)
    .map((s) => ({
      key: s.source ?? '(none)',
      label: sourceName(s),
      value: s.registered,
      valueLabel: num(s.registered),
      shareLabel: pct(s.registered, report.registered),
    }));
  const kpis = [
    { key: 'started', value: num(report.started), Icon: Send, tone: 'secondary' },
    { key: 'registered', value: num(report.registered), Icon: CircleCheck, tone: 'success' },
    {
      key: 'conversion',
      value: pct(report.registered, report.started),
      Icon: Percent,
      tone: 'brand',
    },
    { key: 'noCampaign', value: num(noCampaign), Icon: Signpost, tone: 'warning' },
  ] as const;

  return (
    <>
      <PageHeader title={m.title} subtitle={m.subtitle(day(report.from), day(report.to))} />

      <Card className="mb-6">
        {/* Works without JavaScript: a GET form. */}
        <form
          method="get"
          action={PATH}
          aria-label={m.range.label}
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
        >
          <Field
            id="traffic-from"
            name="from"
            type="date"
            label={m.range.from}
            defaultValue={report.from}
          />
          <Field
            id="traffic-to"
            name="to"
            type="date"
            label={m.range.to}
            hint={m.range.hint}
            defaultValue={report.to}
          />
          <div className="flex gap-2 lg:col-span-2">
            <button type="submit" className={buttonClasses({ variant: 'outline' })}>
              {m.range.apply}
            </button>
            <Link href={PATH} className={buttonClasses({ variant: 'ghost' })}>
              {m.range.reset}
            </Link>
          </div>
        </form>
        {range.bad ? (
          <p role="alert" className="mt-3 text-sm font-medium text-danger-strong">
            {m.range.bad}
          </p>
        ) : null}
      </Card>

      <section aria-labelledby="traffic-kpi-title">
        <h2 id="traffic-kpi-title" className="sr-only">
          {m.kpi.heading}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {kpis.map(({ key, value, Icon, tone }) => (
            <StatCard
              key={key}
              title={m.kpi[key]}
              value={value}
              tone={tone}
              icon={<Icon size={24} aria-hidden="true" />}
            />
          ))}
        </div>
      </section>

      {empty ? (
        <div className="mt-6">
          <EmptyState
            icon={<Megaphone size={26} />}
            title={m.empty.title}
            description={m.empty.text}
          />
        </div>
      ) : (
        <>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card className="min-w-0">
              <h2 className="text-lg font-bold tracking-tight text-ink">{m.chart.title}</h2>
              <BarList
                className="mt-6"
                items={bars}
                max={report.registered}
                summary={m.chart.summary(bars[0]?.label ?? m.none)}
                caption={m.chart.caption}
                columns={{ label: m.chart.label, value: m.chart.value, share: m.chart.share }}
                emptyLabel={m.chart.empty}
              />
            </Card>
            <Card className="min-w-0">
              <h2 className="mb-4 text-lg font-bold tracking-tight text-ink">{m.sources.title}</h2>
              <DataTable
                caption={m.sources.caption}
                rows={report.sources}
                rowKey={(row) => row.source ?? '(none)'}
                columns={[
                  {
                    key: 'source',
                    header: m.sources.source,
                    className: 'px-4 py-3 text-sm font-medium text-ink break-all',
                    render: (row) => sourceName(row),
                  },
                  {
                    key: 'started',
                    header: m.sources.started,
                    headerClassName: 'text-right',
                    className: 'whitespace-nowrap px-4 py-3 text-right text-sm text-ink',
                    render: (row) => num(row.started),
                  },
                  {
                    key: 'registered',
                    header: m.sources.registered,
                    headerClassName: 'text-right',
                    className:
                      'whitespace-nowrap px-4 py-3 text-right text-sm font-semibold text-ink',
                    render: (row) => num(row.registered),
                  },
                  {
                    key: 'conversion',
                    header: m.sources.conversion,
                    headerClassName: 'text-right',
                    className: 'whitespace-nowrap px-4 py-3 text-right text-sm text-ink-muted',
                    render: (row) => pct(row.registered, row.started),
                  },
                ]}
              />
            </Card>
          </div>

          {report.campaigns.length > 0 ? (
            <Card className="mt-6 min-w-0">
              <h2 className="text-lg font-bold tracking-tight text-ink">{m.campaigns.title}</h2>
              <p className="mt-1 mb-4 text-sm text-ink-muted">{m.campaigns.subtitle}</p>
              <DataTable
                caption={m.campaigns.caption}
                rows={report.campaigns}
                rowKey={(row) => `${row.source}|${row.medium ?? ''}|${row.campaign ?? ''}`}
                columns={[
                  {
                    key: 'source',
                    header: m.campaigns.source,
                    className: 'px-4 py-3 text-sm font-medium text-ink break-all',
                    render: (row) => row.source,
                  },
                  {
                    key: 'medium',
                    header: m.campaigns.medium,
                    className: 'px-4 py-3 text-sm text-ink break-all',
                    render: (row) => row.medium ?? m.none,
                  },
                  {
                    key: 'campaign',
                    header: m.campaigns.campaign,
                    className: 'px-4 py-3 text-sm text-ink break-all',
                    render: (row) => row.campaign ?? m.none,
                  },
                  {
                    key: 'started',
                    header: m.campaigns.started,
                    headerClassName: 'text-right',
                    className: 'whitespace-nowrap px-4 py-3 text-right text-sm text-ink',
                    render: (row) => num(row.started),
                  },
                  {
                    key: 'registered',
                    header: m.campaigns.registered,
                    headerClassName: 'text-right',
                    className:
                      'whitespace-nowrap px-4 py-3 text-right text-sm font-semibold text-ink',
                    render: (row) => num(row.registered),
                  },
                ]}
              />
            </Card>
          ) : null}
        </>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2">
          <h2 className="text-lg font-bold tracking-tight text-ink">{m.builder.title}</h2>
          <p className="mt-1 mb-4 text-sm text-ink-muted">{m.builder.text}</p>
          <CampaignLinkBuilder m={m.builder} />
        </Card>
        <Card className="min-w-0">
          <h2 className="text-lg font-bold tracking-tight text-ink">{m.notes.title}</h2>
          <ul className="mt-3 list-disc space-y-2 ps-5 text-sm text-ink-muted">
            {m.notes.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
