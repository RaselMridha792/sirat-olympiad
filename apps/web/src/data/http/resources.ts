import {
  CATEGORIES,
  RESOURCE_KINDS,
  RESOURCE_STATUSES,
  isAllowedResourceUrl,
  type AdminLearningResource,
  type LearningResource,
  type Paginated,
} from '@sirat/shared';
import type { DataSource } from '../source.ts';
import { getJson, isRecord, withQuery, type ApiGet } from './request.ts';

/*
 * Learning resources (S16; 06-API "Learning resources"). Reads only: admins write from the browser through lib/api.ts.
 * Shapes are checked and picked field by field; a link that is not plain https is refused here too, so the page never
 * renders one even if the API sent it.
 */

const text = (v: unknown): v is string => typeof v === 'string';
const textOrNull = (v: unknown) => v === null || typeof v === 'string';
const count = (v: unknown) => Number.isInteger(v);
const oneOf = (list: readonly string[], v: unknown) => typeof v === 'string' && list.includes(v);

const isItem = (v: unknown): v is LearningResource =>
  isRecord(v) &&
  text(v.id) &&
  text(v.title) &&
  textOrNull(v.description) &&
  text(v.url) &&
  isAllowedResourceUrl(v.url) &&
  oneOf(RESOURCE_KINDS, v.kind);

const isAdminItem = (v: unknown): v is AdminLearningResource =>
  isRecord(v) &&
  isItem(v as unknown) &&
  (v.category === null || oneOf(CATEGORIES, v.category)) &&
  count(v.position) &&
  oneOf(RESOURCE_STATUSES, v.status) &&
  textOrNull(v.archivedAt) &&
  text(v.createdAt) &&
  text(v.updatedAt) &&
  textOrNull(v.authorName);

const pageOf =
  <T>(isRow: (v: unknown) => v is T) =>
  (v: unknown): v is Paginated<T> =>
    isRecord(v) &&
    Array.isArray(v.items) &&
    v.items.every(isRow) &&
    count(v.page) &&
    count(v.pageSize) &&
    count(v.total);

const pickItem = (r: LearningResource): LearningResource => ({
  id: r.id,
  title: r.title,
  description: r.description,
  url: r.url,
  kind: r.kind,
});

const pickAdminItem = (r: AdminLearningResource): AdminLearningResource => ({
  ...pickItem(r),
  category: r.category,
  position: r.position,
  status: r.status,
  archivedAt: r.archivedAt,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  authorName: r.authorName,
});

export function studentResources(get: ApiGet): Pick<DataSource['student'], 'listResources'> {
  return {
    /** GET /resources: live ones for everyone or the student's category. */
    async listResources(query) {
      const page = await getJson(
        get,
        withQuery('/resources', { page: query.page, pageSize: query.pageSize }),
        pageOf(isItem),
      );
      return {
        items: page.items.map(pickItem),
        page: page.page,
        pageSize: page.pageSize,
        total: page.total,
      };
    },
  };
}

export function adminResources(get: ApiGet): Pick<DataSource['admin'], 'listResources'> {
  return {
    /** GET /admin/resources: live first, every status unless filtered. */
    async listResources(query) {
      const page = await getJson(
        get,
        withQuery('/admin/resources', {
          page: query.page,
          pageSize: query.pageSize,
          status: query.status,
        }),
        pageOf(isAdminItem),
      );
      return {
        items: page.items.map(pickAdminItem),
        page: page.page,
        pageSize: page.pageSize,
        total: page.total,
      };
    },
  };
}
