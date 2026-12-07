import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

import { faqAnswerHref } from '@/lib/messages/routes';
import { markNavIntent } from '@/lib/perf/nav-intent';
import type { FaqItem } from '@/types/messages';
import { LIST_GROUP, LIST_ROW } from '@/components/messages/list-group';

const ROW = LIST_ROW;

/** A question's row: the question in full and a chevron. No icon, no date. */
export function FaqRows({ locale, items, fromForm = false }: { locale: string; items: FaqItem[]; fromForm?: boolean }) {
  return (
    <ul className={LIST_GROUP}>
      {items.map((item) => (
        <li key={item.id}>
          <Link
            href={faqAnswerHref(locale, item.id, { fromForm })}
            onClick={() => markNavIntent()}
            data-testid="feedback-faq-row"
            className={ROW}
          >
            <span className="min-w-0 flex-1 break-words text-base text-workspace-text">{item.question}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-workspace-secondary" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
