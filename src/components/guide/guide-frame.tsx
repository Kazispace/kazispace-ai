import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { getTranslations } from 'next-intl/server';

import { HomeCtas } from '@/components/home/home-ctas';
import { HomeFooter, HomeLogo } from '@/components/home/home-frame';
import { siteForRequest } from '@/lib/homepage-site';

/** The frame of the China site's article pages: the homepage's logo, calls to action and footer around one column. */
export async function guideFrame(children: ReactNode) {
  const locale = 'zh';
  const t = await getTranslations({ locale, namespace: 'home' });
  const { production } = siteForRequest(headers().get('host'), 'cn');
  return (
    <div className="flex min-h-screen flex-col bg-white text-workspace-text" data-testid="guide">
      <header className="sticky top-0 z-30 border-b border-workspace-border bg-white">
        <div className="mx-auto flex max-w-[1120px] items-center gap-3 px-4 py-2 md:py-3">
          <HomeLogo locale={locale} brand={t('china.brand')} />
          <div className="ml-auto">
            <HomeCtas locale={locale} placement="bar" site="cn" />
          </div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[752px] flex-1 flex-col gap-6 px-4 py-8 md:py-12">{children}</main>
      {await HomeFooter({ locale, site: 'cn', production, column: true, languages: false })}
    </div>
  );
}
