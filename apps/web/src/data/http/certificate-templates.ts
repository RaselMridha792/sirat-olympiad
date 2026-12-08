import {
  CERT_TEMPLATE_LIMITS,
  CERTIFICATE_TYPES,
  type AdminCertificateTemplate,
  type AdminCertificateTemplateRow,
  type CertificateSignatory,
  type Paginated,
} from '@sirat/shared';
import type { DataSource } from '../source.ts';
import { getJson, getJsonOrNull, isRecord, withQuery, type ApiGet } from './request.ts';

/*
 * Certificate templates (exam C1; 06-API "Certificate templates and the manual issue"). Reads only: creating,
 * versioning, activating, the signature upload and issue-one are browser writes through lib/api.ts. Every field is
 * checked and picked by name.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (v: unknown): v is string => typeof v === 'string';
const count = (v: unknown) => Number.isInteger(v) && (v as number) >= 0;
const isType = (v: unknown) =>
  typeof v === 'string' && (CERTIFICATE_TYPES as readonly string[]).includes(v);
const isVersionRef = (v: unknown) => isRecord(v) && text(v.id) && count(v.version);

const isRow = (v: unknown): v is AdminCertificateTemplateRow =>
  isRecord(v) &&
  text(v.lineageId) &&
  isType(v.type) &&
  isRecord(v.latest) &&
  isVersionRef(v.latest) &&
  text(v.latest.titleEn) &&
  text(v.latest.titleBn) &&
  text(v.latest.createdAt) &&
  (v.active === null || isVersionRef(v.active)) &&
  count(v.versions);

const isPage = (v: unknown): v is Paginated<AdminCertificateTemplateRow> =>
  isRecord(v) &&
  Array.isArray(v.items) &&
  v.items.every(isRow) &&
  count(v.page) &&
  count(v.pageSize) &&
  count(v.total);

const isSignatory = (v: unknown): v is CertificateSignatory =>
  isRecord(v) &&
  count(v.position) &&
  text(v.nameEn) &&
  text(v.nameBn) &&
  text(v.titleEn) &&
  text(v.titleBn) &&
  (v.imageId === null || text(v.imageId));

const isTemplate = (v: unknown): v is AdminCertificateTemplate =>
  isRecord(v) &&
  text(v.id) &&
  text(v.lineageId) &&
  count(v.version) &&
  isType(v.type) &&
  text(v.titleEn) &&
  text(v.titleBn) &&
  text(v.bodyEn) &&
  text(v.bodyBn) &&
  typeof v.active === 'boolean' &&
  Array.isArray(v.signatories) &&
  v.signatories.length <= CERT_TEMPLATE_LIMITS.signatoriesMax &&
  v.signatories.every(isSignatory) &&
  text(v.createdAt) &&
  text(v.createdByName) &&
  count(v.issuedCount);

export function adminCertificateTemplates(
  get: ApiGet,
): Pick<DataSource['admin'], 'listCertificateTemplates' | 'getCertificateTemplate'> {
  return {
    /** GET /admin/certificate-templates?type=&page=&pageSize= (admin). */
    async listCertificateTemplates(query) {
      const page = await getJson(
        get,
        withQuery('/admin/certificate-templates', {
          type: query.type,
          page: query.page,
          pageSize: query.pageSize,
        }),
        isPage,
      );
      return {
        items: page.items.map((r) => ({
          lineageId: r.lineageId,
          type: r.type,
          latest: {
            id: r.latest.id,
            version: r.latest.version,
            titleEn: r.latest.titleEn,
            titleBn: r.latest.titleBn,
            createdAt: r.latest.createdAt,
          },
          active: r.active ? { id: r.active.id, version: r.active.version } : null,
          versions: r.versions,
        })),
        page: page.page,
        pageSize: page.pageSize,
        total: page.total,
      };
    },

    /** GET /admin/certificate-templates/:id; null for an unknown or malformed id. */
    async getCertificateTemplate(id) {
      if (!UUID.test(id)) return null;
      const t = await getJsonOrNull(
        get,
        `/admin/certificate-templates/${encodeURIComponent(id)}`,
        isTemplate,
      );
      return (
        t && {
          id: t.id,
          lineageId: t.lineageId,
          version: t.version,
          type: t.type,
          titleEn: t.titleEn,
          titleBn: t.titleBn,
          bodyEn: t.bodyEn,
          bodyBn: t.bodyBn,
          active: t.active,
          signatories: t.signatories.map((s) => ({
            position: s.position,
            nameEn: s.nameEn,
            nameBn: s.nameBn,
            titleEn: s.titleEn,
            titleBn: s.titleBn,
            imageId: s.imageId,
          })),
          createdAt: t.createdAt,
          createdByName: t.createdByName,
          issuedCount: t.issuedCount,
        }
      );
    },
  };
}
