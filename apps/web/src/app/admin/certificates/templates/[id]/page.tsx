import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Badge, Card, PageHeader } from '@sirat/ui';
import { ActivateButton } from '@/components/certificates/templates/ActivateButton';
import { TemplateEditor } from '@/components/certificates/templates/TemplateEditor';
import { draftOf } from '@/components/certificates/templates/template-rules';
import { getData } from '@/data';
import { parseId, type SearchParams } from '@/data/query';
import { formatDate, formatNumber } from '@/i18n/format';
import { certificateTemplatesMessages } from '@/i18n/messages/certificate-templates';
import { certificatesMessages } from '@/i18n/messages/certificates';
import { getMessages } from '@/i18n/server';
import { requireAccess } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages(certificateTemplatesMessages);
  return { title: m.list.title };
}

/**
 * One version of a certificate template (exam C1): its texts and signatories exactly as certificates issued with it
 * keep them, how many were issued with it, the switch to make it active, and the editor for the next version.
 */
export default async function CertificateTemplatePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  await requireAccess('/admin/certificates/templates/[id]');
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const templateId = parseId(id);
  if (!templateId) notFound();
  const [{ locale, m }, { m: cm }, data] = await Promise.all([
    getMessages(certificateTemplatesMessages),
    getMessages(certificatesMessages),
    getData(query),
  ]);
  const t = await data.admin.getCertificateTemplate(templateId);
  if (!t) notFound();
  const n = (value: number) => formatNumber(locale, value);
  const d = m.detail;
  const texts = [
    { lang: 'en', label: d.english, title: t.titleEn, body: t.bodyEn },
    { lang: 'bn', label: d.bangla, title: t.titleBn, body: t.bodyBn },
  ];

  return (
    <>
      <Link
        href="/admin/certificates/templates"
        className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-secondary underline-offset-4 hover:underline"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        {d.back}
      </Link>
      <PageHeader
        title={d.title(cm.types[t.type], n(t.version))}
        subtitle={d.made(t.createdByName, formatDate(locale, t.createdAt))}
      />
      <Card className="mb-6 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {t.active ? (
            <Badge tone="success">{d.active}</Badge>
          ) : (
            <Badge tone="neutral">{d.inactive}</Badge>
          )}
          <span className="text-sm text-ink-muted">{d.issued(n(t.issuedCount))}</span>
        </div>
        {t.active ? null : <ActivateButton locale={locale} id={t.id} />}
      </Card>
      <div className="mb-6 grid gap-6 md:grid-cols-2">
        {texts.map((x) => (
          <Card key={x.lang} className="flex flex-col gap-3">
            <h2 className="text-base font-bold text-ink">{x.label}</h2>
            <div lang={x.lang}>
              <p className="text-xs font-semibold uppercase text-ink-muted">{d.heading}</p>
              <p className="font-semibold text-ink">{x.title}</p>
            </div>
            <div lang={x.lang}>
              <p className="text-xs font-semibold uppercase text-ink-muted">{d.body}</p>
              <p className="whitespace-pre-wrap text-ink">{x.body}</p>
            </div>
          </Card>
        ))}
      </div>
      <Card className="mb-6 flex flex-col gap-3">
        <h2 className="text-base font-bold text-ink">{d.signatories}</h2>
        {t.signatories.length === 0 ? (
          <p className="text-sm text-ink-muted">{d.noSignatories}</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-3">
            {t.signatories.map((s) => (
              <li
                key={s.position}
                className="flex flex-col gap-2 rounded-lg border border-line p-3"
              >
                {s.imageId ? (
                  // The stored signature, from the admin-only image route (same origin).
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/admin/certificate-images/${encodeURIComponent(s.imageId)}`}
                    alt={`${d.signature}: ${s.nameEn}`}
                    className="h-14 w-auto max-w-full object-contain"
                  />
                ) : (
                  <span className="text-xs text-ink-muted">{d.noSignature}</span>
                )}
                <span className="font-semibold text-ink">{s.nameEn}</span>
                <span className="text-sm text-ink-muted">{s.titleEn}</span>
                <span lang="bn" className="font-semibold text-ink">
                  {s.nameBn}
                </span>
                <span lang="bn" className="text-sm text-ink-muted">
                  {s.titleBn}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card className="max-w-4xl">
        <h2 className="mb-1 text-lg font-bold text-ink">{d.editTitle}</h2>
        <p className="mb-4 text-sm text-ink-muted">{d.editHint}</p>
        <TemplateEditor
          key={t.id}
          locale={locale}
          typeLabels={cm.types}
          initial={draftOf(t.type, t)}
          baseId={t.id}
        />
      </Card>
    </>
  );
}
