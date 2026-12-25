import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';

import { sitemapFor } from '@/lib/site-seo';

/** Per request: one build serves both sites, told apart by host. */
export const dynamic = 'force-dynamic';

export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapFor(headers().get('host'));
}
