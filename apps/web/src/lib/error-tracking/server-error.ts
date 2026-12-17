import { errorName, stackFrames, stripMessage } from './stack.ts';
import type { TrackedError } from './tracker.ts';

/*
 * A Next server error (instrumentation.ts onRequestError: Server Components, Route Handlers, Server Actions, the
 * proxy) as a tracked error. Kept: the error's type, its frames, the route as its file pattern (`/admin/exams/[id]`,
 * never the request's path, which carries the values and the query), the route type, the method and Next's digest
 * (it matches the server's own log line). Never the message, the URL, a header or a cookie.
 */

// Next's control flow, thrown on purpose (redirect(), notFound(), a dynamic bailout): not errors.
const NEXT_CONTROL =
  /^(?:NEXT_REDIRECT|NEXT_NOT_FOUND|NEXT_HTTP_ERROR_FALLBACK|DYNAMIC_SERVER_USAGE|BAILOUT_TO_CLIENT_SIDE_RENDERING|NEXT_PRERENDER_INTERRUPTED|HANGING_PROMISE_REJECTION)/;
const ROUTE_PATH = /^\/[\w\-/[\]().@]{0,199}$/;
const ROUTE_TYPES = new Set(['render', 'route', 'action', 'proxy']);
const RENDER_SOURCES = new Set([
  'react-server-components',
  'react-server-components-payload',
  'server-rendering',
]);
const METHOD = /^[A-Z]{3,7}$/;
const DIGEST = /^[A-Za-z0-9_-]{1,64}$/;

export function serverErrorEntry(
  error: unknown,
  request: { method?: unknown },
  context: { routePath?: unknown; routeType?: unknown; renderSource?: unknown },
): TrackedError | null {
  const e = error && typeof error === 'object' ? (error as Record<string, unknown>) : {};
  const digest = typeof e.digest === 'string' ? e.digest : undefined;
  if (digest && NEXT_CONTROL.test(digest)) return null;
  const tags: Record<string, string> = { kind: 'server' };
  if (typeof context.routePath === 'string' && ROUTE_PATH.test(context.routePath))
    tags.routePath = context.routePath;
  if (typeof context.routeType === 'string' && ROUTE_TYPES.has(context.routeType))
    tags.routeType = context.routeType;
  if (typeof context.renderSource === 'string' && RENDER_SOURCES.has(context.renderSource))
    tags.renderSource = context.renderSource;
  if (typeof request.method === 'string' && METHOD.test(request.method))
    tags.method = request.method;
  if (digest && DIGEST.test(digest)) tags.digest = digest;
  const stack = typeof e.stack === 'string' ? stripMessage(e.stack, e.message) : '';
  return {
    msg: 'server request error',
    errName: errorName(e.name),
    frames: stackFrames(stack),
    tags,
  };
}
