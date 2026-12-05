'use client';

import { useTranslations } from 'next-intl';

import { feedbackStatusName } from '@/components/messages/feedback-kind';
import { cn } from '@/lib/utils';

/**
 * A feedback's status as its name in a small label (messages.md, Kinds and statuses). Replied uses the primary
 * colour for its text; the name is always there, so the colour is never the only sign.
 */
export function FeedbackStatusLabel({ status }: { status: string }) {
  const t = useTranslations('messages');
  return (
    <span
      data-testid="feedback-status"
      data-status={status}
      className={cn(
        'inline-flex shrink-0 items-center rounded bg-workspace-hover px-1.5 py-0.5 text-xs font-medium',
        status === 'replied' ? 'text-primary' : 'text-workspace-secondary'
      )}
    >
      {feedbackStatusName(t, status)}
    </span>
  );
}
