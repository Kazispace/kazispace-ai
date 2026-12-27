import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';

import { loadArticles } from '@/lib/guide';
import { siteForRequest } from '@/lib/homepage-site';
import { sitemapFor } from '@/lib/site-seo';

/** Per request: one build serves both sites, told apart by host. */
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const host = headers().get('host');
  // A sitemap without the articles would tell search engines that they are gone: when they cannot be read, let the
  // request fail, and the engine comes back.
  const articles = siteForRequest(host).site === 'cn' ? await loadArticles() : [];
  return sitemapFor(host, articles);
}
