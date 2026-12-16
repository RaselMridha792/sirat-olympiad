import type { Category } from './index';
import type { PageQuery } from './dashboard';

// ───────────── Learning resources (S16; 06-API "Learning resources") ─────────────

/** What a resource is; only changes its icon and label. */
export const RESOURCE_KINDS = ['course', 'video', 'document', 'link'] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

export const RESOURCE_LIMITS = {
  title: { min: 3, max: 150 },
  description: { max: 1000 },
  url: { max: 2000 },
  position: { min: 0, max: 9999 },
} as const;

/** Derived by the server from archived_at (never stored). */
export const RESOURCE_STATUSES = ['live', 'archived'] as const;
export type ResourceStatus = (typeof RESOURCE_STATUSES)[number];

/** What a student sees: GET /resources. */
export interface LearningResource {
  id: string;
  title: string;
  description: string | null;
  url: string;
  kind: ResourceKind;
}

/** The admin view of one resource. */
export interface AdminLearningResource extends LearningResource {
  /** null = everyone */
  category: Category | null;
  /** Lower first; ties by creation time. */
  position: number;
  status: ResourceStatus;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  authorName: string | null;
}

/** GET /admin/resources */
export interface AdminResourceQuery extends PageQuery {
  status?: ResourceStatus;
}

/** POST /admin/resources */
export interface ResourceInput {
  title: string;
  description: string | null;
  url: string;
  kind: ResourceKind;
  category: Category | null;
  position?: number;
}

/** PATCH /admin/resources/:id: `expectedUpdatedAt` is the value the form showed (409 `stale` otherwise). */
export type ResourcePatch = Partial<ResourceInput> & { expectedUpdatedAt: string };

/** Refusal codes in ApiError.details. */
export const RESOURCE_REFUSALS = [
  'stale',
  'archived',
  'not_archived',
  'nothing_to_update',
  'url_not_allowed',
] as const;
export type ResourceRefusal = (typeof RESOURCE_REFUSALS)[number];

/**
 * The WHATWG URL parser, present in Node and every browser. This package compiles without DOM or Node types, so only
 * the fields used here are declared (module scope: nothing is added to the consumers' globals).
 */
interface ParsedUrl {
  protocol: string;
  username: string;
  password: string;
  hostname: string;
}
declare const URL: new (input: string) => ParsedUrl;

/**
 * A link students may be sent to: https only, a host with a dot, no user name or password in it (they hide the real
 * host), no spaces. The API refuses anything else (400 `url_not_allowed`) and the database keeps the https prefix.
 */
export function isAllowedResourceUrl(value: string): boolean {
  if (value.length > RESOURCE_LIMITS.url.max || /\s/.test(value)) return false;
  let url: ParsedUrl;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') return false;
  const host = url.hostname;
  return host.includes('.') && !host.startsWith('.') && !host.endsWith('.');
}
