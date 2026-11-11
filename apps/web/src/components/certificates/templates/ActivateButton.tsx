'use client';
import { CheckCircle2 } from 'lucide-react';
import { CERT_TEMPLATE_REFUSALS } from '@sirat/shared';
import { Button } from '@sirat/ui';
import { useCall } from '@/components/admin/rounds/use-call';
import type { Locale } from '@/i18n';
import { pick } from '@/i18n/messages';
import { certificateTemplatesMessages } from '@/i18n/messages/certificate-templates';

/** Makes this version the one its type's new certificates get (exam C1); the previous active one stops. */
export function ActivateButton({ locale, id }: { locale: Locale; id: string }) {
  const m = pick(certificateTemplatesMessages, locale);
  const { pending, problem, run } = useCall(CERT_TEMPLATE_REFUSALS);
  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button
          type="button"
          disabled={pending}
          onClick={() =>
            void run(`/admin/certificate-templates/${encodeURIComponent(id)}/activate`, 'POST')
          }
        >
          <CheckCircle2 aria-hidden="true" size={16} />
          {pending ? m.detail.activating : m.detail.activate}
        </Button>
      </div>
      {problem ? (
        <p role="alert" className="text-sm font-medium text-danger-strong">
          {m.errors[problem]}
        </p>
      ) : null}
    </div>
  );
}
