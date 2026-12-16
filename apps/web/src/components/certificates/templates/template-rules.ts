import {
  CERT_IMAGE_TYPES,
  CERT_TEMPLATE_LIMITS as L,
  certFilledWorstCase,
  certTextProblem,
  type AdminCertificateTemplate,
  type CertificateType,
  type CertTextProblem,
} from '@sirat/shared';

/*
 * The template editor's rules (exam C1), pure for node --test. The API checks the same shared certTextProblem on
 * save; this only lets the admin see a problem at the field before sending.
 */

export interface SignatoryDraft {
  nameEn: string;
  nameBn: string;
  titleEn: string;
  titleBn: string;
  imageId: string | null;
}

export interface TemplateDraft {
  type: CertificateType;
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  signatories: SignatoryDraft[];
}

export const TEXT_FIELDS = ['titleEn', 'titleBn', 'bodyEn', 'bodyBn'] as const;
export type TextField = (typeof TEXT_FIELDS)[number];
export const SIGNATORY_FIELDS = ['nameEn', 'nameBn', 'titleEn', 'titleBn'] as const;
export type SignatoryField = (typeof SIGNATORY_FIELDS)[number];

export const maxOf = (field: TextField): number =>
  field === 'titleEn' || field === 'titleBn' ? L.titleMax : L.bodyMax;

export const emptySignatory = (): SignatoryDraft => ({
  nameEn: '',
  nameBn: '',
  titleEn: '',
  titleBn: '',
  imageId: null,
});

/** A new template's draft, or the next version's, filled from the version it edits. */
export function draftOf(
  type: CertificateType,
  base?: Pick<
    AdminCertificateTemplate,
    'titleEn' | 'titleBn' | 'bodyEn' | 'bodyBn' | 'signatories'
  >,
): TemplateDraft {
  return {
    type,
    titleEn: base?.titleEn ?? '',
    titleBn: base?.titleBn ?? '',
    bodyEn: base?.bodyEn ?? '',
    bodyBn: base?.bodyBn ?? '',
    signatories: (base?.signatories ?? []).map((s) => ({
      nameEn: s.nameEn,
      nameBn: s.nameBn,
      titleEn: s.titleEn,
      titleBn: s.titleBn,
      imageId: s.imageId,
    })),
  };
}

/** The length as printed, worst case (each placeholder at its layout budget). */
export const printedLength = (text: string): number => certFilledWorstCase(text.trim());

export interface DraftProblems {
  text: Partial<Record<TextField, CertTextProblem>>;
  signatories: Array<Partial<Record<SignatoryField, CertTextProblem>>>;
}

/** Every field's problem, as the API would see it after trimming. */
export function draftProblems(draft: TemplateDraft): DraftProblems {
  const text: DraftProblems['text'] = {};
  for (const field of TEXT_FIELDS) {
    const problem = certTextProblem(draft[field].trim(), maxOf(field));
    if (problem) text[field] = problem;
  }
  const signatories = draft.signatories.map((s) => {
    const out: Partial<Record<SignatoryField, CertTextProblem>> = {};
    for (const field of SIGNATORY_FIELDS) {
      const problem = certTextProblem(s[field].trim(), L.signatoryTextMax, false);
      if (problem) out[field] = problem;
    }
    return out;
  });
  return { text, signatories };
}

export const hasProblems = (p: DraftProblems): boolean =>
  Object.keys(p.text).length > 0 || p.signatories.some((s) => Object.keys(s).length > 0);

/** The request body: trimmed texts, signatories left to right; `type` only for a new template. */
export function bodyOf(draft: TemplateDraft, withType: boolean) {
  const texts = {
    titleEn: draft.titleEn.trim(),
    titleBn: draft.titleBn.trim(),
    bodyEn: draft.bodyEn.trim(),
    bodyBn: draft.bodyBn.trim(),
    signatories: draft.signatories.map((s) => ({
      nameEn: s.nameEn.trim(),
      nameBn: s.nameBn.trim(),
      titleEn: s.titleEn.trim(),
      titleBn: s.titleBn.trim(),
      imageId: s.imageId,
    })),
  };
  return withType ? { type: draft.type, ...texts } : texts;
}

/** A file the API would refuse for its size or declared type, before uploading it (the API decides by its bytes). */
export function signatureFileProblem(file: {
  size: number;
  type: string;
}): 'tooLarge' | 'image_rejected' | null {
  if (file.size > L.imageMaxBytes) return 'tooLarge';
  if (!(CERT_IMAGE_TYPES as readonly string[]).includes(file.type)) return 'image_rejected';
  return null;
}
