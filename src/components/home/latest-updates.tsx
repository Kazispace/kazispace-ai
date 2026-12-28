import Link from 'next/link';
import { ArrowRight, Megaphone } from 'lucide-react';

import { ColumnName } from '@/components/guide/column-name';
import { GUIDE_PATH, articlePath, chinaDay, type ArticleCard } from '@/lib/guide';

const SHOWN = 3;
const NEW_FOR_MS = 7 * 24 * 3600_000;

/** 「12月27日」 in China, with the year when it is not this year. */
function day(iso: string, now: number): string {
  const thisYear = chinaDay(iso).slice(0, 4) === chinaDay(new Date(now).toISOString()).slice(0, 4);
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: thisYear ? undefined : 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date(iso));
}

/**
 * KAZI-1807: 「最新动态」, the newest articles right after the hero (kazispace-ui Homepage 0.11, "Look of 最新动态",
 * D88). It alone on the page is orange with a megaphone, so what changes is not taken for the page's fixed content.
 */
export function LatestUpdates({ articles, t }: { articles: readonly ArticleCard[]; t: (key: string) => string }) {
  const now = Date.now();
  return (
    <section id="articles" className="bg-updates-bg" data-testid="home-articles">
      <div className="mx-auto flex max-w-[1120px] flex-col gap-5 px-4 py-10 md:py-14">
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-3.5 gap-y-2">
          <span
            aria-hidden
            className="grid h-[52px] w-[52px] -rotate-3 place-items-center rounded-xl bg-updates-accent text-updates-on-accent md:row-span-2"
          >
            <Megaphone className="h-7 w-7" />
          </span>
          <h2 className="text-2xl font-bold text-updates-title md:self-end">{t('china.articles.section')}</h2>
          <p className="col-span-2 text-sm text-workspace-secondary md:col-span-1 md:col-start-2 md:self-start">
            <span className="font-semibold text-updates-text">
              <ColumnName />
            </span>
            {' · '}
            {t('china.articles.tagline')}
          </p>
        </div>
        <ul className="grid gap-3 md:grid-cols-3 md:gap-5" data-testid="article-list">
          {articles.slice(0, SHOWN).map((a) => (
            <li key={a.slug}>
              <Link
                href={articlePath(a.slug)}
                className="flex h-full flex-col gap-1.5 rounded-xl border-t-4 border-updates-accent bg-white p-4 shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-updates-title md:p-5"
              >
                {a.published_at ? (
                  <span className="flex items-center gap-2 text-sm text-updates-title">
                    {now - Date.parse(a.published_at) < NEW_FOR_MS ? (
                      <span className="rounded bg-updates-title px-1.5 text-xs font-bold leading-5 text-updates-on-accent" data-testid="article-new">
                        {t('china.articles.new')}
                      </span>
                    ) : null}
                    <time dateTime={a.published_at}>{day(a.published_at, now)}</time>
                  </span>
                ) : null}
                <h3 className="text-base font-bold text-updates-text">{a.title}</h3>
                <span className="text-sm text-workspace-secondary">{a.summary}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link href={GUIDE_PATH} className="inline-flex items-center gap-1.5 self-start text-sm font-semibold text-updates-title hover:underline">
          {t('china.articles.all')}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
