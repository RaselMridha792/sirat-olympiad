'use client';
import { useEffect } from 'react';
import { ErrorState } from '@sirat/ui';
import { useClientI18n } from '@/components/I18nProvider';
import { reportClientError } from '@/lib/error-tracking/report-client-error';

/**
 * Body of every dashboard segment's error.tsx. Shows a translated message and a retry, never the
 * raw error (which in production only carries a digest anyway). `retry` (Next 16.3+) re-fetches the
 * segment's server data; `reset` would only re-render the same failed result. The boundary replaces
 * the page and its PageHeader, so the error title is the page's <h1>.
 *
 * A browser-side error is reported to the error tracker (lib/error-tracking); one with a digest came from the server,
 * whose onRequestError (instrumentation.ts) has reported it already.
 */
export function RouteError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
  reset: () => void;
}) {
  const { states } = useClientI18n();
  useEffect(() => {
    if (!error.digest) reportClientError(error, 'render');
  }, [error]);
  return (
    <ErrorState
      title={states.errorTitle}
      titleAs="h1"
      message={states.errorMessage}
      retryLabel={states.retry}
      onRetry={retry}
    />
  );
}
