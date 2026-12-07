import type { ReactNode } from 'react';
import { SECTION_TITLE } from '@/components/messages/list-group';
import { cn } from '@/lib/utils';

/** A section of a tab, named by its heading (messages.md, Accessibility). */
export function MessagesSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`messages-${id}`} data-testid={`messages-${id}`}>
      <h2 id={`messages-${id}`} className={cn('mb-2', SECTION_TITLE)}>
        {title}
      </h2>
      {children}
    </section>
  );
}
