'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

import { Sheet } from '@/components/messages/community-parts';
import { Button } from '@/components/ui/button';
import { REPORT_NOTE_MAX, REPORT_REASONS, reportItem, type ReportReason } from '@/lib/messages/api';
import { useUIStore } from '@/lib/store';

const REASON_KEY: Record<ReportReason, string> = {
  off_topic: 'offTopic',
  politics: 'politics',
  ads: 'ads',
  dating: 'dating',
  harassment: 'harassment',
  other: 'other',
};

/**
 * Reporting a post or a comment that is not the user's own (messages.md, Reporting): one reason is required,
 * a note of up to 300 characters is optional. After sending, the sheet closes with a toast. Reporting again
 * changes nothing and shows the same toast. The app does not show how many reports an item has and does not
 * hide the item itself.
 */
export function ReportSheet({ target, onClose }: { target: { type: 'post' | 'comment'; id: number } | null; onClose: () => void }) {
  const t = useTranslations('messages');
  const tStates = useTranslations('states');
  const tCommon = useTranslations('common');
  const showToast = useUIStore((s) => s.showToast);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const open = target != null;
  useEffect(() => {
    if (!open) return;
    setReason(null);
    setNote('');
  }, [open]);

  const send = async () => {
    if (!target || !reason || sending) return;
    setSending(true);
    const res = await reportItem(target.type, target.id, { reason, ...(note.trim() ? { note: note.trim() } : {}) });
    setSending(false);
    if (res.success) {
      onClose();
      showToast(t('community.report.done'), 'info');
    } else {
      showToast(tStates('retry'), 'error');
    }
  };

  return (
    <Sheet open={open} title={t('community.report.title')} onClose={onClose} testId="report">
      <form
        className="mt-4"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <div role="radiogroup" aria-labelledby="report-title">
          {REPORT_REASONS.map((r) => (
            <label key={r} className="flex min-h-11 cursor-pointer items-center gap-3 text-base text-workspace-text">
              <input type="radio" name="report-reason" checked={reason === r} onChange={() => setReason(r)} data-testid={`report-reason-${r}`} className="h-4 w-4" />
              {t(`community.report.reason.${REASON_KEY[r]}`)}
            </label>
          ))}
        </div>
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value.slice(0, REPORT_NOTE_MAX))}
          maxLength={REPORT_NOTE_MAX}
          rows={2}
          aria-label={t('community.report.note')}
          placeholder={t('community.report.note')}
          data-testid="report-note"
          className="mt-2 w-full rounded-lg border border-workspace-border bg-workspace-input p-2 text-base text-workspace-text placeholder:text-workspace-placeholder focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="ghost" className="min-h-11" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" className="min-h-11" disabled={!reason || sending} data-testid="report-send">
            {t('community.report.send')}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
