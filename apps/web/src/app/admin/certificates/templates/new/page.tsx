import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { CERTIFICATE_TYPES } from '@sirat/shared';
import { Card, PageHeader } from '@sirat/ui';
import { TemplateEditor } from '@/components/certificates/templates/TemplateEditor';
import { draftOf } from '@/components/certificates/templates/template-rules';
import { parseEnum, type SearchParams } from '@/data/query';
import { certificateTemplatesMessages } from '@/i18n/messages/certificate-templates';
import { certificatesMessages } from '@/i18n/messages/certificates';
import { getMessages } from '@/i18n/server';
import { requireAccess } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages(certificateTemplatesMessages);
  return { title: m.editor.newTitle };
}

/** A new certificate template (exam C1): saved as version 1, not active; it then opens at its own page. */
export default async function NewCertificateTemplatePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireAccess('/admin/certificates/templates/new');
  const params = await searchParams;
  const [{ locale, m }, { m: cm }] = await Promise.all([
    getMessages(certificateTemplatesMessages),
    getMessages(certificatesMessages),
  ]);
  const type = parseEnum(params.type, CERTIFICATE_TYPES) ?? 'participation';
  return (
    <>
      <Link
        href="/admin/certificates/templates"
        className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-secondary underline-offset-4 hover:underline"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        {m.detail.back}
      </Link>
      <PageHeader title={m.editor.newTitle} subtitle={m.editor.newSubtitle} />
      <Card className="max-w-4xl">
        <TemplateEditor locale={locale} typeLabels={cm.types} initial={draftOf(type)} />
      </Card>
    </>
  );
}
