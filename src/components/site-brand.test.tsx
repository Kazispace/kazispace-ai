/**
 * @vitest-environment jsdom
 *
 * kazispace-ui D86: on the China site's Chinese pages the app calls itself 卡兹空间; everywhere else it is KaziSpace.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NextIntlClientProvider, useTranslations } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/zh/mine' }));

import { SiteBrand, useBrandText } from '@/components/site-brand';
import { chineseBrandMessages } from '@/lib/brand';
import { PREVIEW_SITE_KEY } from '@/lib/china-site';
import { APP_TITLE } from '@/lib/homepage-site';
import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';

function strings(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([k, v]) => strings(v, path ? `${path}.${k}` : k));
}

function Sample({ locale }: { locale: string }) {
  const t = useTranslations('mine');
  return <p>{`${t('logoutConfirmContent')}|${useBrandText(locale)('欢迎来到 KaziSpace')}`}</p>;
}

describe('the Chinese name after sign-in', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    root = createRoot(host);
    document.title = APP_TITLE;
  });
  afterEach(() => {
    act(() => root.unmount());
    window.sessionStorage.clear();
  });
  const render = (site: 'cn' | 'intl', locale: 'zh' | 'en') => {
    window.sessionStorage.setItem(PREVIEW_SITE_KEY, site);
    act(() =>
      root.render(
        <NextIntlClientProvider locale={locale} messages={locale === 'zh' ? zh : en} timeZone="UTC">
          <SiteBrand>
            <Sample locale={locale} />
          </SiteBrand>
        </NextIntlClientProvider>
      )
    );
    return host.textContent;
  };

  it('is shown on the China site in Chinese, in strings, server text and the page title', () => {
    expect(render('cn', 'zh')).toBe('确定要退出卡兹空间吗？|欢迎来到卡兹空间');
    expect(document.title).toBe('卡兹空间 KaziSpace — 看得见的英语进步');
  });

  it('is not shown on the international site in Chinese, nor on the China site in English', () => {
    expect(render('intl', 'zh')).toBe('确定要退出 KaziSpace 吗？|欢迎来到 KaziSpace');
    expect(document.title).toBe(APP_TITLE);
    expect(render('cn', 'en')).toContain('KaziSpace');
    expect(document.title).toBe(APP_TITLE);
  });

  it('leaves the Mini Program under its own name and the China site\'s two-name strings, and changes nothing else', () => {
    const before = strings(zh);
    const after = strings(chineseBrandMessages(zh));
    expect(after.map(([k]) => k)).toEqual(before.map(([k]) => k));
    expect(after.filter(([, v]) => v.includes('KaziSpace')).map(([k]) => k)).toEqual([
      'home.china.siteName',
      'home.china.meta.title',
      'home.china.meta.description',
      'checkout.useMiniProgram',
    ]);
    expect(after.filter(([, v]) => / 卡兹空间|卡兹空间 [一-龥]/.test(v))).toEqual([]);
    const other = new Map(before);
    for (const [k, v] of after) if (!v.includes('卡兹空间')) expect(v).toBe(other.get(k));
  });
});
