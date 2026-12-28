import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';

import { loadArticlesOrLast } from '@/lib/guide';
import { siteForRequest } from '@/lib/homepage-site';
import { sitemapFor } from '@/lib/site-seo';

/** Per request: one build serves both sites, told apart by host. */
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const host = headers().get('host');
  // Always answers, with the homepages at least. An address missing from a sitemap for a while is not taken out of
  // search; a page that answers "not found" is.
  const articles = siteForRequest(host).site === 'cn' ? await loadArticlesOrLast() : [];
  return sitemapFor(host, articles);
}
