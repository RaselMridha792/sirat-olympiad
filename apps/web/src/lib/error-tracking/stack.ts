/*
 * Error tracking for the web (RULEBOOK §12; DECISIONS 2026-12-17 "Error tracking for the web"): the parts that turn an
 * error into fields that may leave the process. The rules are the API's (apps/api/src/common/error-tracking): the
 * error's type and its stack frames only, never its message; a path with its values taken out. Pure, no node: import,
 * so it runs in the browser, in both Next runtimes and under node --test.
 */

export const MAX_TEXT = 200;
export const MAX_FRAMES = 50;

/** An error's type as Sentry shows it (`TypeError`, `ChunkLoadError`); anything else is `Error`. */
export const ERROR_NAME = /^[A-Za-z_$][\w$.]{0,99}$/;

export function errorName(value: unknown): string {
  return typeof value === 'string' && ERROR_NAME.test(value) ? value : 'Error';
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A path with its values taken out, as the API does it: a UUID becomes `:id`, and any other segment of 6 or more
 * characters with a digit in it (an invoice, a verification code, a token) becomes `:value`. No query, no hash.
 */
export function normalizePath(path: string): string {
  return path
    .split(/[?#]/)[0]!
    .split('/')
    .map((s) => (UUID.test(s) ? ':id' : s.length >= 6 && /\d/.test(s) ? ':value' : s))
    .join('/')
    .slice(0, MAX_TEXT);
}

/**
 * The stack without the error's message. V8 starts a stack with `Name: message` (the message may run over several
 * lines); Firefox and Safari list frames only. What is left still goes through stackFrames, which keeps only lines
 * shaped like a frame.
 */
export function stripMessage(stack: string, message: unknown): string {
  if (typeof message !== 'string' || message.length === 0) return stack;
  const at = stack.indexOf(message);
  return at !== -1 && at <= MAX_TEXT ? stack.slice(at + message.length) : stack;
}

export interface StackFrame {
  function: string;
  filename: string;
  lineno: number;
  colno: number;
  in_app: boolean;
}

const V8_NAMED = /^at (?:async )?(.+?) \((.+):(\d+):(\d+)\)$/;
const V8_BARE = /^at (?:async )?(.+):(\d+):(\d+)$/;
// Firefox and Safari: `fn@url:line:col`, `@url:line:col`, Safari's `global code@url:line:col`.
const GECKO = /^([^@]*)@(.+):(\d+):(\d+)$/;
const FUNCTION_NAME = /^[\w$.<>/*[\] :-]{1,100}$/;
const EXTENSION = /^(?:chrome|moz|safari|safari-web|ms-browser)-extension:\/\//;
const MODULE_PATH = /^[\w$.@()[\]/+~-]{1,200}$/;

/**
 * A frame's file as it may leave: a URL keeps only its path (the origin, query and hash dropped): the site's build
 * files under /_next/ as they are (hashed names, no values), any other path with its values taken out;
 * a browser extension is `<extension>`; a server file path or a bundler module id stays. Anything else (a message
 * line that happens to contain `@` and `:1:2`, say) is not a file, and its frame is dropped.
 */
function frameFile(raw: string): { filename: string; in_app: boolean } | null {
  if (EXTENSION.test(raw)) return { filename: '<extension>', in_app: false };
  const url = /^https?:\/\/[^/?#\s]+(\/[^?#\s]*)?/.exec(raw);
  if (url) {
    const path = url[1] ?? '/';
    return path.startsWith('/_next/') && MODULE_PATH.test(path.slice(1, 201))
      ? { filename: path.slice(0, MAX_TEXT), in_app: true }
      : { filename: normalizePath(path), in_app: false };
  }
  let file = raw;
  if (file.startsWith('file://')) file = file.slice('file://'.length);
  // A Windows path (a developer's machine): G:\a\b.js → /a/b.js, then as any server path.
  if (/^[A-Za-z]:[\\/]/.test(file)) file = `/${file.slice(3).replace(/\\/g, '/')}`;
  if (file.startsWith('webpack-internal:///')) {
    const rest = file.slice('webpack-internal:///'.length).split(/[?#]/)[0]!;
    return MODULE_PATH.test(rest)
      ? { filename: `webpack-internal:///${rest}`, in_app: !rest.includes('node_modules') }
      : null;
  }
  if (file.startsWith('node:')) {
    return MODULE_PATH.test(file.slice(5)) ? { filename: file, in_app: false } : null;
  }
  if (file.startsWith('/') && MODULE_PATH.test(file.slice(1, 201))) {
    const filename = file.slice(0, MAX_TEXT);
    return { filename, in_app: filename.includes('/.next/') && !filename.includes('node_modules') };
  }
  return null;
}

/** A stack's frames (V8, Firefox or Safari) as Sentry frames, oldest first; lines that are not frames are dropped. */
export function stackFrames(stack: string): StackFrame[] {
  const out: StackFrame[] = [];
  for (const raw of stack.split('\n')) {
    const line = raw.trim();
    // [function, file, line, column]; a V8 line (`at …`) is never read as Firefox's, whose `@` may be in its path.
    let parts: [string, string, string, string] | null = null;
    if (line.startsWith('at ')) {
      const named = V8_NAMED.exec(line);
      const bare = named ? null : V8_BARE.exec(line);
      if (named) parts = [named[1]!, named[2]!, named[3]!, named[4]!];
      else if (bare) parts = ['', bare[1]!, bare[2]!, bare[3]!];
    } else {
      const gecko = GECKO.exec(line);
      if (gecko) parts = [gecko[1]!, gecko[2]!, gecko[3]!, gecko[4]!];
    }
    if (!parts) continue;
    const where = frameFile(parts[1]);
    if (!where) continue;
    out.push({
      function: FUNCTION_NAME.test(parts[0]) ? parts[0] : '?',
      filename: where.filename,
      lineno: Number(parts[2]),
      colno: Number(parts[3]),
      in_app: where.in_app,
    });
    if (out.length >= MAX_FRAMES) break;
  }
  return out.reverse();
}
