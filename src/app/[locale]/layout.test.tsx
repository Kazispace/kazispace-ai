/**
 * @vitest-environment jsdom
 */
/** kazispace-ui D86: every page under `[locale]` gets 卡兹空间 on the China site in Chinese, because the layout wraps it. */
import { renderToStaticMarkup } from 'react-dom/server';
import { useTranslations } from 'next-intl';
import { beforeEach, expect, it, vi } from 'vitest';

import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';

const site = vi.hoisted(() => ({ china: true }));
vi.mock('next/font/google', () => ({ Inter: () => ({ variable: '' }) }));
vi.mock('next-intl/server', async () => ({
  setRequestLocale: () => undefined,
  getMessages: async () => messages,
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/zh/mine', notFound: vi.fn() }));
vi.mock('@/lib/china-site', () => ({ useChinaSite: () => site.china }));
vi.mock('@/components/providers', () => ({ Providers: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/app-chrome', () => ({ AppChrome: () => null }));
vi.mock('@/components/tma/tma-script', () => ({ TmaScript: () => null }));
vi.mock('@/components/perf/web-vitals-reporter', () => ({ WebVitalsReporter: () => null }));
vi.mock('next-intl', async (original) => {
  const real = await original<typeof import('next-intl')>();
  // Next.js gives the provider its locale on the server; here the test does.
  return {
    ...real,
    NextIntlClientProvider: (props: Parameters<typeof real.NextIntlClientProvider>[0]) => (
      <real.NextIntlClientProvider timeZone="UTC" {...props} locale={props.locale ?? locale} />
    ),
  };
});

import LocaleLayout from './layout';

let locale = 'zh';
let messages: typeof zh | typeof en = zh;
const Page = () => <p>{useTranslations('mine')('logoutConfirmContent')}</p>;
const render = async () => renderToStaticMarkup(await LocaleLayout({ children: <Page />, params: { locale } }));

beforeEach(() => {
  site.china = true;
  locale = 'zh';
  messages = zh;
});

it('signed-in pages say 卡兹空间 on the China site in Chinese, and KaziSpace elsewhere', async () => {
  expect(await render()).toContain('确定要退出卡兹空间吗');
  site.china = false;
  expect(await render()).toContain('KaziSpace');
  site.china = true;
  locale = 'en';
  messages = en;
  expect(await render()).toContain('KaziSpace');
});
