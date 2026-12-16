'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Save, Trash2, Upload } from 'lucide-react';
import {
  CERT_IMAGE_TYPES,
  CERT_TEMPLATE_LIMITS as L,
  CERT_TEMPLATE_REFUSALS,
  CERTIFICATE_TYPES,
  type AdminCertificateTemplate,
  type CertificateImageInfo,
  type CertificateType,
} from '@sirat/shared';
import { Button, Field, SelectField, TextAreaField } from '@sirat/ui';
import { refusalOf, type Refusal } from '@/components/admin/rounds/refusal';
import type { Locale } from '@/i18n';
import { formatNumber } from '@/i18n/format';
import { pick } from '@/i18n/messages';
import { certificateTemplatesMessages } from '@/i18n/messages/certificate-templates';
import { api, ApiRequestError, SessionExpiredError } from '@/lib/api';
import {
  bodyOf,
  draftProblems,
  emptySignatory,
  hasProblems,
  maxOf,
  printedLength,
  signatureFileProblem,
  SIGNATORY_FIELDS,
  TEXT_FIELDS,
  type SignatoryDraft,
  type SignatoryField,
  type TemplateDraft,
  type TextField,
} from './template-rules';

type Problem = Refusal<(typeof CERT_TEMPLATE_REFUSALS)[number]> | 'tooLarge';

/**
 * A new template, or the next version of one (exam C1). Plain text with {name}, {round} and {date}; each field shows
 * its problem and its printed length before sending. Signature images upload one by one and are referenced by id.
 * Saving opens the saved version's page; it is never made active here.
 */
export function TemplateEditor({
  locale,
  typeLabels,
  initial,
  baseId,
}: {
  locale: Locale;
  typeLabels: Record<CertificateType, string>;
  initial: TemplateDraft;
  /** The version this edits (POST /:id/versions); without it, a new template (POST, with its type). */
  baseId?: string;
}) {
  const m = pick(certificateTemplatesMessages, locale);
  const e = m.editor;
  const n = (value: number) => formatNumber(locale, value);
  const router = useRouter();
  const [draft, setDraft] = useState<TemplateDraft>(initial);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const problems = draftProblems(draft);
  const isNew = baseId === undefined;

  const setText = (field: TextField, value: string) => setDraft((d) => ({ ...d, [field]: value }));
  const setSignatory = (i: number, patch: Partial<SignatoryDraft>) =>
    setDraft((d) => ({
      ...d,
      signatories: d.signatories.map((s, j) => (j === i ? { ...s, ...patch } : s)),
    }));

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setTried(true);
    setProblem(null);
    if (hasProblems(problems)) return setProblem('invalid');
    setSaving(true);
    try {
      const saved = await api<AdminCertificateTemplate>(
        isNew
          ? '/admin/certificate-templates'
          : `/admin/certificate-templates/${encodeURIComponent(baseId)}/versions`,
        { method: 'POST', body: JSON.stringify(bodyOf(draft, isNew)) },
      );
      router.push(`/admin/certificates/templates/${encodeURIComponent(saved.id)}`);
      router.refresh();
    } catch (error) {
      if (!(error instanceof SessionExpiredError))
        setProblem(refusalOf(error, CERT_TEMPLATE_REFUSALS));
      setSaving(false);
    }
  }

  const fieldError = (p: string | undefined) =>
    tried && p ? e.fieldProblems[p as keyof typeof e.fieldProblems] : undefined;

  return (
    <form onSubmit={save} className="flex flex-col gap-5" noValidate>
      {isNew ? (
        <SelectField
          id="template-type"
          name="type"
          label={e.type}
          value={draft.type}
          options={CERTIFICATE_TYPES.map((t) => ({ value: t, label: typeLabels[t] }))}
          onChange={(ev) => setDraft((d) => ({ ...d, type: ev.target.value as CertificateType }))}
        />
      ) : null}
      <p className="text-sm text-ink-muted">{e.rules}</p>
      <div className="grid gap-4 md:grid-cols-2">
        {TEXT_FIELDS.map((field) => {
          const props = {
            id: `template-${field}`,
            name: field,
            label: e[field],
            value: draft[field],
            error: fieldError(problems.text[field]),
            hint: e.length(n(printedLength(draft[field])), n(maxOf(field))),
            lang: field.endsWith('Bn') ? 'bn' : 'en',
            autoComplete: 'off',
          };
          return field.startsWith('title') ? (
            <Field key={field} {...props} onChange={(ev) => setText(field, ev.target.value)} />
          ) : (
            <TextAreaField
              key={field}
              {...props}
              rows={5}
              onChange={(ev) => setText(field, ev.target.value)}
            />
          );
        })}
      </div>

      {draft.signatories.map((s, i) => (
        <fieldset key={i} className="flex flex-col gap-3 rounded-lg border border-line p-4">
          <legend className="px-1 text-sm font-semibold text-ink">{e.signatory(n(i + 1))}</legend>
          <div className="grid gap-3 md:grid-cols-2">
            {SIGNATORY_FIELDS.map((field: SignatoryField) => (
              <Field
                key={field}
                id={`signatory-${i}-${field}`}
                name={`signatory-${i}-${field}`}
                label={
                  {
                    nameEn: e.nameEn,
                    nameBn: e.nameBn,
                    titleEn: e.roleEn,
                    titleBn: e.roleBn,
                  }[field]
                }
                lang={field.endsWith('Bn') ? 'bn' : 'en'}
                maxLength={L.signatoryTextMax}
                autoComplete="off"
                value={s[field]}
                error={fieldError(problems.signatories[i]?.[field])}
                onChange={(ev) => setSignatory(i, { [field]: ev.target.value })}
              />
            ))}
          </div>
          <SignatureUpload
            locale={locale}
            index={i}
            imageId={s.imageId}
            onChange={(imageId) => setSignatory(i, { imageId })}
          />
          <div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                setDraft((d) => ({ ...d, signatories: d.signatories.filter((_, j) => j !== i) }))
              }
            >
              <Trash2 aria-hidden="true" size={16} />
              {e.remove}
            </Button>
          </div>
        </fieldset>
      ))}
      {draft.signatories.length < L.signatoriesMax ? (
        <div>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setDraft((d) => ({ ...d, signatories: [...d.signatories, emptySignatory()] }))
            }
          >
            <Plus aria-hidden="true" size={16} />
            {e.add}
          </Button>
        </div>
      ) : null}

      {problem ? (
        <p role="alert" className="text-sm font-medium text-danger-strong">
          {m.errors[problem]}
        </p>
      ) : null}
      <div>
        <Button type="submit" disabled={saving}>
          <Save aria-hidden="true" size={16} />
          {saving ? e.saving : isNew ? e.save : e.saveVersion}
        </Button>
      </div>
    </form>
  );
}

/** One signatory's image: upload a PNG or JPEG (the API decides by its bytes), show it, or drop it. */
function SignatureUpload({
  locale,
  index,
  imageId,
  onChange,
}: {
  locale: Locale;
  index: number;
  imageId: string | null;
  onChange: (imageId: string | null) => void;
}) {
  const m = pick(certificateTemplatesMessages, locale);
  const e = m.editor;
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const id = `signature-${index}`;

  async function upload() {
    if (!file || uploading) return;
    const early = signatureFileProblem(file);
    if (early) return setProblem(early);
    setUploading(true);
    setProblem(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const image = await api<CertificateImageInfo>('/admin/certificate-images', {
        method: 'POST',
        body: form,
      });
      onChange(image.id);
      setFile(null);
    } catch (error) {
      if (!(error instanceof SessionExpiredError))
        setProblem(
          error instanceof ApiRequestError && error.status === 413
            ? 'tooLarge'
            : refusalOf(error, CERT_TEMPLATE_REFUSALS),
        );
    }
    setUploading(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        {e.signature}
      </label>
      {imageId ? (
        <div className="flex flex-wrap items-center gap-3">
          {/* The stored signature, from the admin-only image route (same origin, never rendered as a document). */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/admin/certificate-images/${encodeURIComponent(imageId)}`}
            alt={m.detail.signature}
            className="h-14 w-auto max-w-64 rounded border border-line bg-surface object-contain"
          />
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
            {e.dropSignature}
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <input
          id={id}
          name={id}
          type="file"
          accept={CERT_IMAGE_TYPES.join(',')}
          aria-describedby={`${id}-hint`}
          className="text-sm"
          onChange={(ev) => {
            const chosen = ev.target.files?.[0] ?? null;
            setFile(chosen);
            setProblem(chosen ? signatureFileProblem(chosen) : null);
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!file || uploading}
          onClick={() => void upload()}
        >
          <Upload aria-hidden="true" size={16} />
          {uploading ? e.uploading : e.upload}
        </Button>
      </div>
      <p id={`${id}-hint`} className="text-xs text-ink-muted">
        {e.signatureHint}
      </p>
      {problem ? (
        <p role="alert" className="text-sm font-medium text-danger-strong">
          {m.errors[problem]}
        </p>
      ) : null}
    </div>
  );
}
