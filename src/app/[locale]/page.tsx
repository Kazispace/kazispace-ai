import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { Homepage } from '@/components/home/homepage';
import { loadArticles, showsArticles, type ArticleCard } from '@/lib/guide';
import { CHINA_HERO_PHOTO, HOME_COVERS, siteForRequest } from '@/lib/homepage-site';
import {
  homeMetaKeys,
  homeStructuredData,
  jsonForScript,
  languageAlternates,
  searchLocale,
  siteOrigin,
  verificationTagsFor,
} from '@/lib/site-seo';

/**
 * Rendered per request: which site this is (and whether its homepage is live) comes from
 * the request's host. Pre-rendered at build time there is no host, which reads as a preview
 * and would put the placeholder homepage on the production sites.
 */
export const dynamic = 'force-dynamic';

interface LocaleHomeProps {
  params: { locale: string };
  searchParams?: { site?: string | string[] };
}

export async function generateMetadata({ params, searchParams }: LocaleHomeProps): Promise<Metadata> {
  const t = await getTranslations({ locale: params.locale, namespace: 'home' });
  // The China site has its own title and description, and no drawn cover in link previews (Homepage 0.9).
  const { site } = siteForRequest(headers().get('host'), searchParams?.site);
  const keys = homeMetaKeys(site);
  const title = t(keys.title);
  const description = t(keys.description);
  const image = site === 'cn' ? CHINA_HERO_PHOTO : HOME_COVERS[0];
  const origin = siteOrigin(headers().get('host'));
  return {
    // Without it the share image's address was http://localhost:3000/….
    metadataBase: origin ? new URL(origin) : undefined,
    title,
    description,
    alternates: origin
      ? {
          canonical: `${origin}/${searchLocale(site, params.locale)}`,
          languages: languageAlternates(origin, site),
        }
      : undefined,
    openGraph: { title, description, images: [image] },
    other: verificationTagsFor(headers().get('host')),
  };
}

/**
 * KAZI-1245 (kazispace-ui D30, Homepage 0.2): the locale root is the public homepage, for
 * everyone, on every host.
 */
export default async function LocaleHome({ params, searchParams }: LocaleHomeProps) {
  setRequestLocale(params.locale);
  const { site, production } = siteForRequest(headers().get('host'), searchParams?.site);
  const t = await getTranslations({ locale: params.locale, namespace: 'home' });
  const keys = homeMetaKeys(site);
  const structuredData = homeStructuredData({
    host: headers().get('host'),
    locale: params.locale,
    title: t(keys.title),
    description: t(keys.description),
  });
  // Without the articles the homepage is whole: never wait long for them, never fail on them.
  const articles: ArticleCard[] = showsArticles(site, params.locale) ? await loadArticles(1500).catch(() => []) : [];
  return (
    <>
      {structuredData ? (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonForScript(structuredData) }} />
      ) : null}
      <Homepage locale={params.locale} site={site} production={production} articles={articles} />
    </>
  );
}
