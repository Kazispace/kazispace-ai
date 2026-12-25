'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, ExternalLink } from 'lucide-react';

import type { CitationItem } from '@/lib/clinic/citation-list';
import { cn } from '@/lib/utils';

type CitationListProps = {
  items: CitationItem[];
  className?: string;
};

/** A source with no title shows its link's domain (kazispace-ui Chat reply 0.1.7). */
export function citationLabel(item: CitationItem): string {
  const title = (item.title ?? '').trim();
  if (title) return title;
  try {
    return new URL(item.url).hostname.replace(/^www\./, '') || item.url;
  } catch {
    return item.url;
  }
}

/**
 * KAZI-223: Research citation_list custom_component — compact clickable sources.
 * KAZI-1772 (kazispace-ui Chat reply 0.1.11): folded under its "Sources · N" line; a tap opens or folds it. Whether it
 * is open lives only while this reply is on screen.
 */
export function CitationList({ items, className }: CitationListProps) {
  const t = useTranslations('chat');
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (items.length === 0) return null;

  return (
    <div
      data-citation-list=""
      className={cn(
        'mt-2 rounded-lg border border-gray-200 bg-gray-50/80 px-2.5 py-1.5',
        className,
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        data-testid="citation-list-toggle"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-1 text-left text-xs font-medium text-gray-500 hover:text-gray-700"
      >
        {t('sources')}
        <span className="font-normal text-gray-400">· {items.length}</span>
        <ChevronDown
          className={cn('ml-auto h-3.5 w-3.5 transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      <ul id={listId} hidden={!open} className="mt-1 max-h-48 space-y-1 overflow-y-auto">
        {items.map((item, i) => (
          // A web search can return the same URL twice: keep both keys distinct (#324 review ②).
          <li key={`${i}:${item.url}`} className="min-w-0">
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              title={item.url}
              className="inline-flex max-w-full items-start gap-1 text-sm text-primary underline-offset-2 hover:underline"
            >
              <ExternalLink
                className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70"
                aria-hidden
              />
              <span className="min-w-0 truncate">{citationLabel(item)}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
