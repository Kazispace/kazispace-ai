/**
 * kazispace-ui D85: on the China site in Chinese, sign-in says 卡兹空间 in its title and, from the server's first
 * answer, under the logo. Everywhere else it is KaziSpace.
 */
import { NextIntlClientProvider, createTranslator } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';

const request = vi.hoisted(() => ({ host: '' }));
vi.mock('next/headers', () => ({ headers: () => new Headers({ host: request.host }) }));
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale, namespace }: { locale: 'zh' | 'en'; namespace: 'home' }) =>
    createTranslator({ locale, namespace, messages: locale === 'zh' ? zh : en }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }) }));

import LoginLayout, { generateMetadata } from '@/app/[locale]/login/layout';
import LoginPage from '@/app/[locale]/login/page';

function tagline(locale: 'zh' | 'en') {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={locale === 'zh' ? zh : en} timeZone="UTC">
      <LoginLayout>
        <LoginPage params={{ locale }} />
      </LoginLayout>
    </NextIntlClientProvider>
  );
  return html.match(/data-testid="login-tagline">(.*?)<\/p>/)![1].replace(/<[^>]*>/g, '');
}

describe('the product name on sign-in', () => {
  it.each([
    ['www.kazispace.cn', 'zh', '登录 | 卡兹空间 KaziSpace', `卡兹空间 · ${zh.login.tagline}`],
    ['www.kazispace.cn', 'en', 'Log in | KaziSpace', en.login.tagline],
    ['kazispace.ai', 'zh', '登录 | KaziSpace', zh.login.tagline],
    ['kazispace.ai', 'en', 'Log in | KaziSpace', en.login.tagline],
  ] as const)('%s in %s', async (host, locale, title, line) => {
    request.host = host;
    expect((await generateMetadata({ params: { locale } })).title).toBe(title);
    expect(tagline(locale)).toBe(line);
  });
});
