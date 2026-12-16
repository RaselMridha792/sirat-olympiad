'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Check, Copy } from 'lucide-react';
import { campaignLink, normalizeUtmValue, UTM_MAX_LENGTH } from '@sirat/shared';
import { Field, SelectField } from '@sirat/ui';
import type { AdminTrafficMessages } from '@/i18n/messages/admin-traffic';

const PAGES = { home: '/', register: '/register' } as const;
type Page = keyof typeof PAGES;
type CopyState = 'idle' | 'copied' | 'failed';

// The origin never changes while the page is open; the server render has none (no link until hydrated).
const noSubscribe = () => () => {};
const clientOrigin = () => window.location.origin;
const serverOrigin = () => '';

/**
 * Builds a campaign link on this site's own address (the admin pages and the public site share the origin): the
 * values are normalised exactly as the proxy will store them, so what the admin types is what the report shows.
 * Nothing is sent anywhere; copying uses the clipboard, with a by-hand fallback (the link is select-all).
 */
export function CampaignLinkBuilder({ m }: { m: AdminTrafficMessages['builder'] }) {
  const origin = useSyncExternalStore(noSubscribe, clientOrigin, serverOrigin);
  const [page, setPage] = useState<Page>('register');
  const [source, setSource] = useState('');
  const [medium, setMedium] = useState('');
  const [campaign, setCampaign] = useState('');
  const [copy, setCopy] = useState<CopyState>('idle');

  useEffect(() => {
    if (copy !== 'copied') return;
    const timer = setTimeout(() => setCopy('idle'), 2000);
    return () => clearTimeout(timer);
  }, [copy]);

  const s = normalizeUtmValue(source);
  const link =
    s && origin
      ? campaignLink(`${origin}${PAGES[page]}`, {
          source: s,
          medium: normalizeUtmValue(medium),
          campaign: normalizeUtmValue(campaign),
        })
      : null;

  async function copyLink() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SelectField
          id="utm-page"
          name="page"
          label={m.page}
          value={page}
          onChange={(e) => setPage(e.target.value as Page)}
          options={(Object.keys(PAGES) as Page[]).map((p) => ({ value: p, label: m.pages[p] }))}
        />
        <Field
          id="utm-source"
          name="source"
          label={m.source}
          hint={m.sourceHint}
          value={source}
          maxLength={UTM_MAX_LENGTH}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setSource(e.target.value)}
        />
        <Field
          id="utm-medium"
          name="medium"
          label={m.medium}
          hint={m.mediumHint}
          value={medium}
          maxLength={UTM_MAX_LENGTH}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setMedium(e.target.value)}
        />
        <Field
          id="utm-campaign"
          name="campaign"
          label={m.campaign}
          hint={m.campaignHint}
          value={campaign}
          maxLength={UTM_MAX_LENGTH}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setCampaign(e.target.value)}
        />
      </div>
      <div>
        <p className="text-sm font-semibold text-ink">{m.result}</p>
        {link ? (
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
            <output
              htmlFor="utm-page utm-source utm-medium utm-campaign"
              className="block min-w-0 flex-1 select-all break-all rounded-control border border-line bg-page px-3 py-2 font-mono text-sm text-ink"
            >
              {link}
            </output>
            <button
              type="button"
              onClick={() => void copyLink()}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-control border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-page focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {copy === 'copied' ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Copy size={16} aria-hidden="true" />
              )}
              {copy === 'copied' ? m.copied : m.copy}
            </button>
          </div>
        ) : (
          <p className="mt-2 text-sm text-ink-muted">{m.needSource}</p>
        )}
        <p
          role="status"
          aria-live="polite"
          className={copy === 'failed' ? 'mt-2 text-sm text-danger-strong' : 'sr-only'}
        >
          {copy === 'failed' ? m.copyFailed : copy === 'copied' ? m.copied : ''}
        </p>
      </div>
    </div>
  );
}
