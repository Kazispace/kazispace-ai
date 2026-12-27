import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { ArticleList } from '@/components/guide/article-list';
import { ColumnName } from '@/components/guide/column-name';
import { guideFrame } from '@/components/guide/guide-frame';
import { GUIDE_PATH, loadArticles, showsArticles } from '@/lib/guide';
import { CHINA_HERO_PHOTO, siteForRequest } from '@/lib/homepage-site';
import { siteOrigin } from '@/lib/site-seo';

/** Per request: the host says which site this is, and an edit is live at once. */
export const dynamic = 'force-dynamic';

interface Props {
  params: { locale: string };
  searchParams?: { site?: string | string[] };
}

/** The other site has no articles (Homepage 0.11). */
function isHere({ params, searchParams }: Props): boolean {
  return showsArticles(siteForRequest(headers().get('host'), searchParams?.site).site, params.locale);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  if (!isHere(props)) notFound();
  const t = await getTranslations({ locale: 'zh', namespace: 'home.china' });
  const origin = siteOrigin(headers().get('host'));
  const title = `${t('articles.metaTitle')} | ${t('siteName')}`;
  const description = t('articles.metaDescription');
  return {
    metadataBase: origin ? new URL(origin) : undefined,
    title,
    description,
    alternates: origin ? { canonical: `${origin}${GUIDE_PATH}` } : undefined,
    openGraph: { title, description, images: [CHINA_HERO_PHOTO] },
    // An empty page is not worth finding.
    robots: (await loadArticles()).length === 0 ? { index: false } : undefined,
  };
}

export default async function GuidePage(props: Props) {
  if (!isHere(props)) notFound();
  setRequestLocale('zh');
  const t = await getTranslations({ locale: 'zh', namespace: 'home.china.articles' });
  const articles = await loadArticles();
  return guideFrame(
    <>
      <header className="flex flex-col gap-2">
        <h1 className="text-[30px] font-semibold leading-tight">
          <ColumnName />
        </h1>
        <p className="text-base text-workspace-secondary">{t('tagline')}</p>
      </header>
      {articles.length > 0 ? <ArticleList articles={articles} /> : <p className="text-workspace-secondary">{t('empty')}</p>}
    </>
  );
}
