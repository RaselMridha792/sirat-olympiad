'use client';
import { useState } from 'react';
import { BadgePlus } from 'lucide-react';
import {
  CERT_TEMPLATE_LIMITS as L,
  CERT_TEMPLATE_REFUSALS,
  CERTIFICATE_TYPES,
  type CertificateIssueOneResult,
  type CertificateType,
} from '@sirat/shared';
import { Button, Field, SelectField } from '@sirat/ui';
import { useCall } from '@/components/admin/rounds/use-call';
import type { Locale } from '@/i18n';
import { formatNumber } from '@/i18n/format';
import { pick } from '@/i18n/messages';
import { certificateTemplatesMessages } from '@/i18n/messages/certificate-templates';

/**
 * One certificate for one student the issue run missed (exam C1): POST /api/admin/certificates/issue-one with a
 * reason, kept in the audit log. The API decides who may get it and whether the type fits the round.
 */
export function IssueOneForm({
  locale,
  rounds,
  typeLabels,
}: {
  locale: Locale;
  rounds: Array<{ id: string; name: string }>;
  typeLabels: Record<CertificateType, string>;
}) {
  const m = pick(certificateTemplatesMessages, locale);
  const t = m.issueOne;
  const n = (value: number) => formatNumber(locale, value);
  const { pending, problem, setProblem, run } = useCall(CERT_TEMPLATE_REFUSALS);
  const [email, setEmail] = useState('');
  const [type, setType] = useState<CertificateType>('participation');
  const [roundId, setRoundId] = useState(rounds[0]?.id ?? '');
  const [reason, setReason] = useState('');
  const [issued, setIssued] = useState<CertificateIssueOneResult | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setIssued(null);
    if (!email.trim() || !roundId || reason.trim().length < L.reasonMin)
      return setProblem('invalid');
    const answer = await run<CertificateIssueOneResult>('/admin/certificates/issue-one', 'POST', {
      email: email.trim(),
      type,
      roundId,
      reason: reason.trim(),
    });
    if (answer && answer !== true) {
      setIssued(answer);
      setEmail('');
      setReason('');
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <div>
        <h2 className="text-lg font-bold text-ink">{t.title}</h2>
        <p className="text-sm text-ink-muted">{t.hint}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="issue-one-email"
          name="email"
          type="email"
          label={t.email}
          autoComplete="off"
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          id="issue-one-reason"
          name="reason"
          label={t.reason}
          autoComplete="off"
          maxLength={L.reasonMax}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <SelectField
          id="issue-one-type"
          name="type"
          label={t.type}
          value={type}
          options={CERTIFICATE_TYPES.map((v) => ({ value: v, label: typeLabels[v] }))}
          onChange={(e) => setType(e.target.value as CertificateType)}
        />
        <SelectField
          id="issue-one-round"
          name="round"
          label={t.round}
          value={roundId}
          options={rounds.map((r) => ({ value: r.id, label: r.name }))}
          onChange={(e) => setRoundId(e.target.value)}
        />
      </div>
      {problem ? (
        <p role="alert" className="text-sm font-medium text-danger-strong">
          {m.errors[problem]}
        </p>
      ) : null}
      {issued ? (
        <p role="status" className="text-sm font-semibold text-success-strong">
          {t.issued(issued.serial)}{' '}
          {issued.templateVersion === null ? t.noVersion : t.version(n(issued.templateVersion))}
        </p>
      ) : null}
      <div>
        <Button type="submit" disabled={pending}>
          <BadgePlus aria-hidden="true" size={16} />
          {pending ? m.pending : t.submit}
        </Button>
      </div>
    </form>
  );
}
