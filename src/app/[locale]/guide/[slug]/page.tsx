import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { articleView } from '@/components/guide/article-view';
import { articlePath, loadArticle, showsArticles, type Article } from '@/lib/guide';
import { CHINA_HERO_PHOTO, siteForRequest } from '@/lib/homepage-site';
import { articleStructuredData, jsonForScript, siteOrigin } from '@/lib/site-seo';

export const dynamic = 'force-dynamic';

interface Props {
  params: { locale: string; slug: string };
  searchParams?: { site?: string | string[] };
}

/** The published article, or "not found": also for a draft, a taken-down one, and on the site that has none. */
async function published({ params, searchParams }: Props): Promise<Article> {
  const { site } = siteForRequest(headers().get('host'), searchParams?.site);
  return (showsArticles(site, params.locale) ? await loadArticle(params.slug) : null) ?? notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const article = await published(props);
  const siteName = (await getTranslations({ locale: 'zh', namespace: 'home' }))('china.siteName');
  const origin = siteOrigin(headers().get('host'));
  const { title, summary: description } = article;
  return {
    metadataBase: origin ? new URL(origin) : undefined,
    title: `${title} | ${siteName}`,
    description,
    alternates: origin ? { canonical: `${origin}${articlePath(article.slug)}` } : undefined,
    openGraph: { type: 'article', title, description, images: [CHINA_HERO_PHOTO] },
  };
}

export default async function ArticlePage(props: Props) {
  const article = await published(props);
  setRequestLocale('zh');
  const origin = siteOrigin(headers().get('host'));
  return (
    <>
      {origin ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonForScript(articleStructuredData(origin, article)) }}
        />
      ) : null}
      {await articleView(article)}
    </>
  );
}
