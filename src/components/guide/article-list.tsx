import Link from 'next/link';

import { articlePath, type ArticleCard } from '@/lib/guide';
import { cn } from '@/lib/utils';

/** Titles and summaries, each card one link. `columns`: up to three beside each other on desktop (the homepage). */
export function ArticleList({ articles, columns = false }: { articles: readonly ArticleCard[]; columns?: boolean }) {
  const Title = columns ? 'h3' : 'h2';
  return (
    <ul className={cn('grid gap-3', columns && 'md:grid-cols-3 md:gap-6')} data-testid="article-list">
      {articles.map((a) => (
        <li key={a.slug}>
          <Link
            href={articlePath(a.slug)}
            className="flex h-full flex-col gap-1 rounded-xl border border-workspace-border bg-white p-4 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:p-5"
          >
            <Title className="text-base font-semibold">{a.title}</Title>
            <span className="text-sm text-workspace-secondary">{a.summary}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
