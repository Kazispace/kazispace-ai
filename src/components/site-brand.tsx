'use client';

import { useEffect, useMemo, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { NextIntlClientProvider, useLocale, useMessages, useNow, useTimeZone, useTranslations } from 'next-intl';

import { chineseBrandMessages, chineseBrandText } from '@/lib/brand';
import { useChinaSite } from '@/lib/china-site';
import { APP_TITLE } from '@/lib/homepage-site';

/** The China site in Chinese, where the product is 卡兹空间 (kazispace-ui D85, D86). False until the browser has said. */
function useChineseBrand(locale: string): boolean {
  return useChinaSite() === true && locale === 'zh';
}

/** For text the server wrote, such as the welcome message, which the Mini Program shows too. */
export function useBrandText(locale: string): (text: string) => string {
  return useChineseBrand(locale) ? chineseBrandText : asIs;
}
const asIs = (text: string) => text;

/**
 * Puts 卡兹空间 in the app's own strings on the China site's Chinese pages. The pages are built once for both sites,
 * so only the browser knows which one it is on. The tree is the same either way: nothing remounts.
 */
export function SiteBrand({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const messages = useMessages();
  const chinese = useChineseBrand(locale);
  const shown = useMemo(() => (chinese ? chineseBrandMessages(messages) : messages), [chinese, messages]);
  return (
    <NextIntlClientProvider locale={locale} messages={shown} now={useNow()} timeZone={useTimeZone()}>
      {chinese ? <ChineseTitle /> : null}
      {children}
    </NextIntlClientProvider>
  );
}

/** The app's screens have one page title for both sites, in English: on the China site's Chinese pages, the site's own. */
function ChineseTitle() {
  const title = useTranslations('home')('china.meta.title');
  const pathname = usePathname();
  useEffect(() => {
    if (document.title === APP_TITLE) document.title = title;
  }, [pathname, title]);
  return null;
}
