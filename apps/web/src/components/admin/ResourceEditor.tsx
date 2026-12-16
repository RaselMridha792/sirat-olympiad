'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { BookPlus, Pencil } from 'lucide-react';
import {
  CATEGORIES,
  RESOURCE_KINDS,
  RESOURCE_LIMITS,
  isAllowedResourceUrl,
  type AdminLearningResource,
  type Category,
  type ResourceKind,
} from '@sirat/shared';
import { Button, Dialog, Field, SelectField, TextAreaField } from '@sirat/ui';
import type { Locale } from '@/i18n';
import { pick } from '@/i18n/messages';
import { adminResourcesMessages } from '@/i18n/messages/admin-resources';
import { api, SessionExpiredError } from '@/lib/api';
import { parsePosition, resourceProblem, type ResourceProblem } from './resource-problem';

/** The fields of a resource the edit dialog needs (picked by the page). */
export type EditableResource = Pick<
  AdminLearningResource,
  'id' | 'title' | 'description' | 'url' | 'kind' | 'category' | 'position' | 'updatedAt'
>;

type FieldProblem = 'title' | 'description' | 'url' | 'position';
type Problem = ResourceProblem | FieldProblem;
const FIELD_PROBLEMS: readonly Problem[] = [
  'title',
  'description',
  'url',
  'position',
  'urlNotAllowed',
];

/**
 * "New resource" and "Edit": a dialog that writes through api() (POST /api/admin/resources, or PATCH with the version
 * the dialog opened, so another admin's change is never overwritten: 409 stale). Plain text and an https link only.
 */
export function ResourceEditor({
  locale,
  categoryLabels,
  resource,
}: {
  locale: Locale;
  categoryLabels: Record<Category, string>;
  /** Absent: create. */
  resource?: EditableResource;
}) {
  const m = pick(adminResourcesMessages, locale);
  const router = useRouter();
  const key = resource?.id ?? 'new';
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(resource?.title ?? '');
  const [description, setDescription] = useState(resource?.description ?? '');
  const [url, setUrl] = useState(resource?.url ?? '');
  const [kind, setKind] = useState<ResourceKind>(resource?.kind ?? 'course');
  const [category, setCategory] = useState<string>(resource?.category ?? '');
  const [position, setPosition] = useState(String(resource?.position ?? 0));
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  function close() {
    if (pending) return;
    setOpen(false);
    setProblem(null);
  }

  /** The first field that is not valid, checked as the API will check it. */
  function fieldProblem(t: string, d: string, u: string, p: number | null): FieldProblem | null {
    const { title: tl, description: dl } = RESOURCE_LIMITS;
    if (t.length < tl.min || t.length > tl.max) return 'title';
    if (d.length > dl.max) return 'description';
    if (!isAllowedResourceUrl(u)) return 'url';
    if (p === null) return 'position';
    return null;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    const t = title.trim().replace(/\s+/g, ' ');
    const d = description.trim();
    const u = url.trim();
    const p = parsePosition(position);
    const bad = fieldProblem(t, d, u, p);
    if (bad || p === null) {
      setProblem(bad ?? 'position');
      return;
    }
    const fields = {
      title: t,
      description: d === '' ? null : d,
      url: u,
      kind,
      category: (category || null) as Category | null,
      position: p,
    };
    setPending(true);
    setProblem(null);
    try {
      await api<AdminLearningResource>(
        resource ? `/admin/resources/${encodeURIComponent(resource.id)}` : '/admin/resources',
        {
          method: resource ? 'PATCH' : 'POST',
          body: JSON.stringify(
            resource ? { expectedUpdatedAt: resource.updatedAt, ...fields } : fields,
          ),
        },
      );
      if (!resource) {
        setTitle('');
        setDescription('');
        setUrl('');
        setKind('course');
        setCategory('');
        setPosition('0');
      }
      setOpen(false);
      router.refresh();
    } catch (error) {
      if (error instanceof SessionExpiredError) return;
      setProblem(resourceProblem(error));
    } finally {
      setPending(false);
    }
  }

  const general = problem && !FIELD_PROBLEMS.includes(problem) ? m.errors[problem] : null;
  return (
    <>
      <Button
        type="button"
        variant={resource ? 'ghost' : 'primary'}
        size="sm"
        onClick={() => setOpen(true)}
      >
        {resource ? (
          <Pencil aria-hidden="true" size={16} />
        ) : (
          <BookPlus aria-hidden="true" size={16} />
        )}
        {resource ? m.editor.edit : m.editor.create}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={resource ? m.editor.editTitle : m.editor.createTitle}
        closeLabel={m.editor.cancel}
      >
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <Field
            id={`res-title-${key}`}
            name="title"
            label={m.editor.titleLabel}
            value={title}
            maxLength={RESOURCE_LIMITS.title.max}
            onChange={(e) => setTitle(e.target.value)}
            error={problem === 'title' ? m.errors.title : undefined}
          />
          <Field
            id={`res-url-${key}`}
            name="url"
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            label={m.editor.urlLabel}
            hint={m.editor.urlHint}
            value={url}
            maxLength={RESOURCE_LIMITS.url.max}
            onChange={(e) => setUrl(e.target.value)}
            error={
              problem === 'url'
                ? m.errors.url
                : problem === 'urlNotAllowed'
                  ? m.errors.urlNotAllowed
                  : undefined
            }
          />
          <TextAreaField
            id={`res-description-${key}`}
            name="description"
            label={m.editor.descriptionLabel}
            hint={m.editor.descriptionHint}
            value={description}
            maxLength={RESOURCE_LIMITS.description.max}
            onChange={(e) => setDescription(e.target.value)}
            error={problem === 'description' ? m.errors.description : undefined}
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <SelectField
              id={`res-kind-${key}`}
              name="kind"
              label={m.editor.kind}
              value={kind}
              onChange={(e) => setKind(e.target.value as ResourceKind)}
              options={RESOURCE_KINDS.map((k) => ({ value: k, label: m.kind[k] }))}
            />
            <SelectField
              id={`res-audience-${key}`}
              name="category"
              label={m.editor.audience}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder={m.everyone}
              options={CATEGORIES.map((c) => ({ value: c, label: categoryLabels[c] }))}
            />
            <Field
              id={`res-position-${key}`}
              name="position"
              inputMode="numeric"
              label={m.editor.position}
              hint={m.editor.positionHint}
              value={position}
              maxLength={4}
              onChange={(e) => setPosition(e.target.value)}
              error={problem === 'position' ? m.errors.position : undefined}
            />
          </div>
          {general ? (
            <p role="alert" className="text-sm font-medium text-danger-strong">
              {general}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close} disabled={pending}>
              {m.editor.cancel}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? m.editor.pending : resource ? m.editor.saveEdit : m.editor.save}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
