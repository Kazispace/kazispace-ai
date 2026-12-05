import type { ReactNode } from 'react';

/** A section of a tab, named by its heading (messages.md, Accessibility). */
export function MessagesSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`messages-${id}`} data-testid={`messages-${id}`}>
      <h2 id={`messages-${id}`} className="mb-2 text-sm font-semibold text-workspace-text">
        {title}
      </h2>
      {children}
    </section>
  );
}
