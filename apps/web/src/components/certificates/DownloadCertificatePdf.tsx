'use client';
import { useState } from 'react';
import { FileDown } from 'lucide-react';
import type { AdmitCardPdfLocale, CertificatePdfStatus } from '@sirat/shared';
import { Button } from '@sirat/ui';
import { fetchAdmitPdf, PdfStillPending } from '@/components/admit-card/pdf-download';
import { api, SessionExpiredError } from '@/lib/api';

export interface DownloadCertificatePdfLabels {
  button: string;
  preparing: string;
  done: string;
  hint: string;
  slow: string;
  failed: string;
}

/**
 * "Download PDF" on the student's certificate (core C2): POST /certificates/:id/pdf asks the worker to make it, then
 * GET polls until the file is there (the admit card's loop, `fetchAdmitPdf`), and the browser saves it. The caller's
 * own certificate only (the API checks); the file passes through api() and is never kept beyond the download.
 */
export function DownloadCertificatePdf({
  certificateId,
  serial,
  locale,
  labels,
}: {
  certificateId: string;
  serial: string;
  locale: AdmitCardPdfLocale;
  labels: DownloadCertificatePdfLabels;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; problem: boolean } | null>(null);
  const path = `/certificates/${encodeURIComponent(certificateId)}/pdf`;

  async function download() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const file = await fetchAdmitPdf({
        request: () =>
          api<CertificatePdfStatus>(path, { method: 'POST', body: JSON.stringify({ locale }) }),
        download: () => api<Blob>(`${path}?locale=${locale}`, { as: 'blob' }),
        wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = `certificate-${serial}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setMessage({ text: labels.done, problem: false });
    } catch (error) {
      if (error instanceof SessionExpiredError) return; // api() is taking the browser to /login
      setMessage({
        text: error instanceof PdfStillPending ? labels.slow : labels.failed,
        problem: true,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => void download()}
        disabled={busy}
      >
        <FileDown aria-hidden="true" size={16} />
        {busy ? labels.preparing : labels.button}
      </Button>
      <p className="mt-2 text-xs text-ink-muted">{labels.hint}</p>
      <p
        role="status"
        aria-live="polite"
        className={
          message
            ? `mt-1 text-xs ${message.problem ? 'text-danger-strong' : 'text-ink-muted'}`
            : 'sr-only'
        }
      >
        {message?.text ?? ''}
      </p>
    </div>
  );
}
