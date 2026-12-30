/**
 * What search engines (and the AI assistants that read them) are given about the pages that
 * open without signing in: robots.txt, sitemap.xml and the homepage's structured data.
 */
import type { MetadataRoute } from 'next';

import { CANONICAL_HOST, SUPPORTED_LOCALES, type SupportedLocale } from '@/lib/constants';
import { GUIDE_PATH, articlePath, type Article, type ArticleCard } from '@/lib/guide';
import { BRAND, CHINA_HERO_PHOTO, CHINESE_BRAND, SITE_FACTS, normalizeHost, siteForRequest, type HomepageSite } from '@/lib/homepage-site';

/** Each site's one address in search. */
const CANONICAL_HOSTS: Record<HomepageSite, string> = { cn: CANONICAL_HOST, intl: 'kazispace.ai' };

/**
 * The only hosts crawlers may read: each site's canonical host, and its other name. Any other
 * host (the Netlify site's own address, a CDN origin) would be a second copy, so it stays closed.
 */
const SEARCHABLE_HOSTS = new Set([
  ...Object.values(CANONICAL_HOSTS),
  'kazispace.cn', // pragma: allowlist secret
  'www.kazispace.ai',
]);

/**
 * The languages a site is offered in to search engines. On the China site the Russian, Kazakh
 * and Uzbek homepages are still English text (`home.china.*`): add each one here once it is
 * translated.
 */
export function searchLocalesFor(site: HomepageSite): readonly SupportedLocale[] {
  return site === 'cn' ? ['zh', 'en'] : SUPPORTED_LOCALES;
}

/** The language a homepage is really in: one the site is not translated into yet shows English. */
export function searchLocale(site: HomepageSite, locale: string): string {
  return (searchLocalesFor(site) as readonly string[]).includes(locale) ? locale : 'en';
}

/** The same page in each language, for `hreflang`. */
export function languageAlternates(origin: string, site: HomepageSite): Record<string, string> {
  return Object.fromEntries(searchLocalesFor(site).map((l) => [l, `${origin}/${l}`]));
}

/** The public address of the site a request is for: its canonical host, or a preview's own. */
export function siteOrigin(host: string | null | undefined): string | null {
  const h = normalizeHost(host);
  if (!h) return null;
  const { site, production } = siteForRequest(h);
  return `https://${production ? CANONICAL_HOSTS[site] : h}`;
}

/** Every crawler may read the two public sites; every other host stays out of search. */
export function robotsFor(host: string | null | undefined): MetadataRoute.Robots {
  const origin = siteOrigin(host);
  if (!origin || !SEARCHABLE_HOSTS.has(normalizeHost(host))) {
    return { rules: { userAgent: '*', disallow: '/' } };
  }
  return { rules: { userAgent: '*', allow: '/', disallow: '/api/' }, sitemap: `${origin}/sitemap.xml` };
}

/**
 * The pages worth finding that open without signing in: the homepage in each language the site offers, and on the
 * China site the articles and the page that lists them (Homepage 0.11). Add each new public page here.
 */
export function sitemapFor(host: string | null | undefined, articles: readonly ArticleCard[] = []): MetadataRoute.Sitemap {
  const origin = siteOrigin(host);
  if (!origin || !SEARCHABLE_HOSTS.has(normalizeHost(host))) return [];
  const { site } = siteForRequest(host);
  const languages = languageAlternates(origin, site);
  const homepages = searchLocalesFor(site).map((l) => ({ url: `${origin}/${l}`, alternates: { languages } }));
  if (site !== 'cn' || articles.length === 0) return homepages;
  const newest = articles.map((a) => a.updated_at).sort().at(-1);
  return [
    ...homepages,
    { url: `${origin}${GUIDE_PATH}`, lastModified: newest },
    ...articles.map((a) => ({ url: `${origin}${articlePath(a.slug)}`, lastModified: a.updated_at })),
  ];
}

/**
 * Codes that prove to a webmaster platform that the site is ours: `<meta name=… content=…>` on the
 * homepage. Keep them after the check passes; the platform looks again and drops a site without its tag.
 * The other way is a file at the site root: `public/baidu_verify_codeva-*.html`,
 * `public/sogousiteverification.txt`, `public/shenma-site-verification.txt`, `public/BingSiteAuth.xml`
 * and `public/e7abb19b8a615e80e5d35fc90848b2eb.txt` (sent as 360's).
 * Their bytes must not change either.
 */
const VERIFICATION_TAGS: Record<HomepageSite, Record<string, string>> = {
  cn: {
    'baidu-site-verification': 'codeva-pTJkhh1VWy', // pragma: allowlist secret
  },
  intl: {},
};

/** The verification tags for a request: only on the public addresses the platforms were given. */
export function verificationTagsFor(host: string | null | undefined): Record<string, string> {
  return SEARCHABLE_HOSTS.has(normalizeHost(host)) ? VERIFICATION_TAGS[siteForRequest(host).site] : {};
}

/** Where each site's title and description are under `home`: the China site has its own (Homepage 0.9). */
export function homeMetaKeys(site: HomepageSite) {
  return site === 'cn'
    ? ({ title: 'china.meta.title', description: 'china.meta.description' } as const)
    : ({ title: 'meta.title', description: 'meta.description' } as const);
}

/** schema.org facts for the homepage: only what the page or `SITE_FACTS` already states. */
export function homeStructuredData(input: {
  host: string | null | undefined;
  locale: string;
  title: string;
  description: string;
}) {
  const origin = siteOrigin(input.host);
  if (!origin) return null;
  const { site } = siteForRequest(input.host);
  const { companyName } = SITE_FACTS[site];
  const locales = searchLocalesFor(site);
  // Both names on the China site, the page's own language first, so a search for either finds it (D85).
  const chinese = site === 'cn' && input.locale === 'zh';
  const name = chinese ? CHINESE_BRAND : BRAND;
  const otherNames = site === 'cn' ? [chinese ? BRAND : CHINESE_BRAND] : [];
  const alternate = otherNames.length ? { alternateName: otherNames } : {};
  const organization = { '@id': `${origin}/#organization` };
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        ...organization,
        name,
        ...alternate,
        ...(companyName ? { legalName: companyName } : {}),
        url: origin,
        logo: `${origin}/brand/kazispace-mark.png`,
      },
      {
        '@type': 'WebSite',
        '@id': `${origin}/#website`,
        name,
        ...alternate,
        url: origin,
        inLanguage: [...locales],
        publisher: organization,
      },
      {
        '@type': 'WebApplication',
        '@id': `${origin}/#app`,
        name,
        alternateName: otherNames.length ? [...otherNames, input.title] : input.title,
        description: input.description,
        url: `${origin}/${input.locale}`,
        inLanguage: searchLocale(site, input.locale),
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Web',
        publisher: organization,
      },
    ],
  };
}

/** schema.org facts for one article. Its author is the company: no person is named on the page. */
export function articleStructuredData(origin: string, article: Article) {
  const { companyName } = SITE_FACTS.cn;
  const publisher = {
    '@type': 'Organization',
    name: CHINESE_BRAND,
    alternateName: BRAND,
    ...(companyName ? { legalName: companyName } : {}),
    url: origin,
    logo: `${origin}/brand/kazispace-mark.png`,
  };
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.title,
    description: article.summary,
    datePublished: article.published_at,
    dateModified: article.updated_at,
    inLanguage: 'zh',
    mainEntityOfPage: `${origin}${articlePath(article.slug)}`,
    image: `${origin}${CHINA_HERO_PHOTO}`,
    author: publisher,
    publisher,
  };
}

/** JSON for an inline script: `<` is escaped so no value can close the tag. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
