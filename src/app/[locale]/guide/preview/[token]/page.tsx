import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';

import { articleView } from '@/components/guide/article-view';
import { loadPreview, showsArticles } from '@/lib/guide';
import { siteForRequest } from '@/lib/homepage-site';

/** The ops site's "preview" opens this: the copy as last saved, behind a signed link that runs out. */
export const dynamic = 'force-dynamic';

/** Never in search, and the link is not handed to the sites the article links to. */
export const metadata: Metadata = { title: '预览', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function ArticlePreviewPage({
  params,
  searchParams,
}: {
  params: { locale: string; token: string };
  searchParams?: { site?: string | string[] };
}) {
  const { site } = siteForRequest(headers().get('host'), searchParams?.site);
  const article = showsArticles(site, params.locale) ? await loadPreview(params.token) : null;
  if (!article) notFound();
  setRequestLocale('zh');
  return articleView(article, true);
}
