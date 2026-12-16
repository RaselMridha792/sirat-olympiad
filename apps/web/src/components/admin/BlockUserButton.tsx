'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { USER_BLOCK_REASON, type UserBlockResult } from '@sirat/shared';
import { Button, Dialog, Field } from '@sirat/ui';
import type { Locale } from '@/i18n';
import { pick } from '@/i18n/messages';
import { adminUserBlockMessages } from '@/i18n/messages/admin-user-block';
import { api, SessionExpiredError } from '@/lib/api';
import { blockProblem, type BlockProblem } from './block-problem';

/**
 * Block or unblock an account in its detail dialog on /admin/users: POST /api/admin/users/:id/block|unblock through
 * api(), with a reason (audited). A block ends every session of the account at once (06-API "Admin students list").
 */
export function BlockUserButton({
  locale,
  userId,
  action,
}: {
  locale: Locale;
  userId: string;
  action: 'block' | 'unblock';
}) {
  const all = pick(adminUserBlockMessages, locale);
  const m = all[action];
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<BlockProblem | null>(null);
  const [done, setDone] = useState('');

  function close() {
    if (pending) return;
    setOpen(false);
    setProblem(null);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    const text = reason.trim();
    if (text.length < USER_BLOCK_REASON.min || text.length > USER_BLOCK_REASON.max) {
      setProblem('reason');
      return;
    }
    setPending(true);
    setProblem(null);
    try {
      const result = await api<UserBlockResult>(
        `/admin/users/${encodeURIComponent(userId)}/${action}`,
        { method: 'POST', body: JSON.stringify({ reason: text }) },
      );
      setOpen(false);
      setReason('');
      if (!result.changed) setDone(m.unchanged);
      else setDone(action === 'block' ? all.block.done(result.sessionsEnded) : all.unblock.done);
      router.refresh();
    } catch (error) {
      if (error instanceof SessionExpiredError) return;
      setProblem(blockProblem(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          setDone('');
          setOpen(true);
        }}
      >
        {m.button}
      </Button>
      {done ? (
        <p role="status" className="mt-2 text-sm text-ink-muted">
          {done}
        </p>
      ) : null}
      <Dialog open={open} onClose={close} title={m.title} closeLabel={all.cancel}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <p className="text-sm text-ink-muted">{m.intro}</p>
          <Field
            id={`${action}-user-reason`}
            name="reason"
            label={all.reason}
            value={reason}
            maxLength={USER_BLOCK_REASON.max}
            autoComplete="off"
            onChange={(e) => setReason(e.target.value)}
            error={problem === 'reason' ? all.errors.reason : undefined}
          />
          {problem && problem !== 'reason' ? (
            <p role="alert" className="text-sm font-medium text-danger-strong">
              {all.errors[problem]}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close} disabled={pending}>
              {all.cancel}
            </Button>
            <Button
              type="submit"
              variant={action === 'block' ? 'danger' : 'primary'}
              disabled={pending}
            >
              {pending ? m.pending : m.submit}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
