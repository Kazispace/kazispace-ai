import Link from 'next/link';

import { articlePath, type ArticleCard } from '@/lib/guide';

/** The column's titles and summaries, each card one link. */
export function ArticleList({ articles }: { articles: readonly ArticleCard[] }) {
  return (
    <ul className="grid gap-3" data-testid="article-list">
      {articles.map((a) => (
        <li key={a.slug}>
          <Link
            href={articlePath(a.slug)}
            className="flex h-full flex-col gap-1 rounded-xl border border-workspace-border bg-white p-4 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:p-5"
          >
            <h2 className="text-base font-semibold">{a.title}</h2>
            <span className="text-sm text-workspace-secondary">{a.summary}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
