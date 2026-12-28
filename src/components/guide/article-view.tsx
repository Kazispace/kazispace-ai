import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { ArticleBody } from '@/components/guide/article-body';
import { ColumnName } from '@/components/guide/column-name';
import { guideFrame } from '@/components/guide/guide-frame';
import { HomeCtas } from '@/components/home/home-ctas';
import { GUIDE_PATH, chinaDay, type Article } from '@/lib/guide';

/** One article, as readers see it; `preview` adds the line that says this is the last saved text. */
export async function articleView(article: Article, preview = false) {
  const t = await getTranslations({ locale: 'zh', namespace: 'home.china.articles' });
  return guideFrame(
    <>
      {preview && (
        <p role="status" className="rounded-xl bg-amber-100 px-4 py-3 text-sm text-amber-900" data-testid="article-preview">
          {t('preview')}
        </p>
      )}
      <article className="flex flex-col gap-6">
        <header className="flex flex-col gap-3">
          <Link href={GUIDE_PATH} className="self-start text-sm font-medium text-primary hover:underline">
            <ColumnName />
          </Link>
          <h1 className="text-[28px] font-semibold leading-tight">{article.title}</h1>
          <p className="text-sm text-workspace-muted">
            <time dateTime={article.updated_at}>{t('updated', { date: chinaDay(article.updated_at) })}</time>
          </p>
        </header>
        <ArticleBody text={article.body} />
      </article>
      <aside className="flex flex-col items-center gap-4 rounded-xl bg-workspace-bg px-4 py-8 text-center">
        <p className="text-xl font-semibold">{t('ctaTitle')}</p>
        <HomeCtas locale="zh" placement="closing" site="cn" />
      </aside>
    </>
  );
}
