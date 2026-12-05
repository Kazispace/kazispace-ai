import { cn } from '@/lib/utils';

/** The unread dot: 8px, `color.feedback.error`, never a number (messages.md, Unread). Its words are the caller's. */
export function UnreadDot({ className, testId }: { className?: string; testId?: string }) {
  return (
    <span
      aria-hidden
      data-testid={testId}
      className={cn('inline-block h-2 w-2 shrink-0 rounded-full bg-feedback-error', className)}
    />
  );
}
