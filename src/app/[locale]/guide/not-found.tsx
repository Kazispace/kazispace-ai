import Link from 'next/link';
import { headers } from 'next/headers';
import { getTranslations } from 'next-intl/server';

import { guideFrame } from '@/components/guide/guide-frame';
import { GUIDE_PATH } from '@/lib/guide';
import { isPreviewHost, siteForRequest } from '@/lib/homepage-site';

/** An unknown or taken-down article. The site that has no articles says only "not found". */
export default async function GuideNotFound() {
  const host = headers().get('host');
  if (siteForRequest(host).site !== 'cn' && !isPreviewHost(host)) return <p className="p-8 text-center">404</p>;
  const t = await getTranslations({ locale: 'zh', namespace: 'home.china.articles' });
  return guideFrame(
    <>
      <h1 className="text-2xl font-semibold">{t('notFound')}</h1>
      <Link href={GUIDE_PATH} className="self-start text-sm font-medium text-primary hover:underline">
        {t('all')}
      </Link>
    </>
  );
}
