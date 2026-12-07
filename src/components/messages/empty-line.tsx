import type { LucideIcon } from 'lucide-react';

import { cn } from '@/lib/utils';

/**
 * KAZI-1617 (kazispace-ui messages.md, States): an empty section of Messages is one row in a group, the section's
 * icon then its empty line. It is not tappable. ❌ Former: the empty line alone, as grey text on the page.
 *
 * Still a `<p>` holding the line's text, so what it says and how it is found do not change.
 */
export function EmptyLine({
  icon: Icon,
  children,
  className,
  testId,
}: {
  icon: LucideIcon;
  children: React.ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <p
      data-testid={testId}
      data-empty-line=""
      className={cn(
        'flex min-h-14 items-center gap-3 rounded-lg border border-workspace-border bg-workspace-panel px-4 py-3 text-sm text-workspace-secondary shadow-sm',
        className
      )}
    >
      <Icon className="h-6 w-6 shrink-0 text-workspace-secondary" aria-hidden />
      <span className="min-w-0">{children}</span>
    </p>
  );
}
