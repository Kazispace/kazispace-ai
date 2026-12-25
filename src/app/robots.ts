import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';

import { robotsFor } from '@/lib/site-seo';

/** Per request: one build serves both sites, told apart by host. */
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return robotsFor(headers().get('host'));
}
