/**
 * What search engines (and the AI assistants that read them) are given about the pages that
 * open without signing in: robots.txt, sitemap.xml and the homepage's structured data.
 */
import type { MetadataRoute } from 'next';

import { CANONICAL_HOST, SUPPORTED_LOCALES } from '@/lib/constants';
import { SITE_FACTS, normalizeHost, siteForRequest, type HomepageSite } from '@/lib/homepage-site';

/**
 * The public address of the site a request is for. The China site always answers with its
 * one canonical host: the middleware that redirects the apex there does not run for
 * addresses with a dot, such as /robots.txt.
 */
export function siteOrigin(host: string | null | undefined): string | null {
  const h = normalizeHost(host);
  if (!h) return null;
  return `https://${siteForRequest(h).site === 'cn' ? CANONICAL_HOST : h}`;
}

/** Every crawler may read the site; preview hosts stay out of search altogether. */
export function robotsFor(host: string | null | undefined): MetadataRoute.Robots {
  const origin = siteOrigin(host);
  if (!origin || !siteForRequest(host).production) {
    return { rules: { userAgent: '*', disallow: '/' } };
  }
  return { rules: { userAgent: '*', allow: '/', disallow: '/api/' }, sitemap: `${origin}/sitemap.xml` };
}

/**
 * The homepage in each language: today the only page worth finding that opens without
 * signing in. Add each new public page here.
 */
export function sitemapFor(host: string | null | undefined): MetadataRoute.Sitemap {
  const origin = siteOrigin(host);
  if (!origin || !siteForRequest(host).production) return [];
  const languages = Object.fromEntries(SUPPORTED_LOCALES.map((l) => [l, `${origin}/${l}`]));
  return SUPPORTED_LOCALES.map((l) => ({ url: `${origin}/${l}`, alternates: { languages } }));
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
  const { companyName } = SITE_FACTS[siteForRequest(input.host).site];
  const organization = { '@id': `${origin}/#organization` };
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        ...organization,
        name: 'KaziSpace',
        ...(companyName ? { legalName: companyName } : {}),
        url: origin,
        logo: `${origin}/brand/kazispace-mark.png`,
      },
      {
        '@type': 'WebSite',
        '@id': `${origin}/#website`,
        name: 'KaziSpace',
        url: origin,
        inLanguage: [...SUPPORTED_LOCALES],
        publisher: organization,
      },
      {
        '@type': 'WebApplication',
        '@id': `${origin}/#app`,
        name: 'KaziSpace',
        alternateName: input.title,
        description: input.description,
        url: `${origin}/${input.locale}`,
        inLanguage: input.locale,
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Web',
        publisher: organization,
      },
    ],
  };
}

/** JSON for an inline script: `<` is escaped so no value can close the tag. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
