import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';
import { homeStructuredData, jsonForScript, robotsFor, searchLocale, siteOrigin, sitemapFor, verificationTagsFor } from '@/lib/site-seo';
import { config } from '@/middleware';

const PREVIEW = 'owen--kazispace.netlify.app';

describe('what search engines are given', () => {
  it('names the canonical host of each site, and the own host of a preview', () => {
    expect(siteOrigin('kazispace.cn')).toBe('https://www.kazispace.cn');
    expect(siteOrigin('www.kazispace.cn:443')).toBe('https://www.kazispace.cn');
    expect(siteOrigin('kazispace.ai')).toBe('https://kazispace.ai');
    expect(siteOrigin('kazispace.netlify.app')).toBe('https://kazispace.ai');
    expect(siteOrigin(PREVIEW)).toBe(`https://${PREVIEW}`);
    expect(siteOrigin(null)).toBeNull();
  });

  it('lets crawlers in on production and points them at the sitemap', () => {
    expect(robotsFor('www.kazispace.cn')).toEqual({
      rules: { userAgent: '*', allow: '/', disallow: '/api/' },
      sitemap: 'https://www.kazispace.cn/sitemap.xml',
    });
    expect(robotsFor('kazispace.ai').sitemap).toBe('https://kazispace.ai/sitemap.xml');
  });

  it.each([PREVIEW, 'kazispace.netlify.app', 'cdn-origin.example.com', 'staging.kazispace.cn', null])(
    'keeps %s out of search: only the public addresses are open',
    (host) => {
      expect(robotsFor(host)).toEqual({ rules: { userAgent: '*', disallow: '/' } });
      expect(sitemapFor(host)).toEqual([]);
    }
  );

  it('lists the homepage in the languages each site is translated into', () => {
    const cn = sitemapFor('www.kazispace.cn');
    expect(cn.map((e) => e.url)).toEqual(['https://www.kazispace.cn/zh', 'https://www.kazispace.cn/en']);
    expect(Object.keys(cn[0].alternates!.languages!)).toEqual(['zh', 'en']);
    expect(sitemapFor('kazispace.ai').map((e) => e.url).sort()).toEqual(
      ['en', 'kk', 'ru', 'uz', 'zh'].map((l) => `https://kazispace.ai/${l}`)
    );
  });

  it('lists the published articles on the China site only (KAZI-1807)', () => {
    const card = (slug: string, updated_at: string) => ({ slug, title: 't', summary: 's', published_at: updated_at, updated_at });
    const articles = [card('b', '2026-12-26T01:00:00Z'), card('a', '2026-12-27T01:00:00Z')];
    expect(sitemapFor('www.kazispace.cn', articles).slice(2)).toEqual([
      { url: 'https://www.kazispace.cn/zh/guide', lastModified: '2026-12-27T01:00:00Z' },
      { url: 'https://www.kazispace.cn/zh/guide/b', lastModified: '2026-12-26T01:00:00Z' },
      { url: 'https://www.kazispace.cn/zh/guide/a', lastModified: '2026-12-27T01:00:00Z' },
    ]);
    expect(sitemapFor('kazispace.ai', articles).some((e) => e.url.includes('guide'))).toBe(false);
    expect(sitemapFor(PREVIEW, articles)).toEqual([]);
  });

  it('does not label the China site\'s English fallback as Russian', () => {
    const data = homeStructuredData({ host: 'www.kazispace.cn', locale: 'ru', title: 't', description: 'd' });
    const [, website, app] = data!['@graph'];
    expect(website).toMatchObject({ inLanguage: ['zh', 'en'] });
    expect(app).toMatchObject({ inLanguage: 'en' });
    // The page's canonical address follows: /ru there is a copy of /en, on kazispace.ai it is not.
    expect(searchLocale('cn', 'ru')).toBe('en');
    expect(searchLocale('cn', 'zh')).toBe('zh');
    expect(searchLocale('intl', 'ru')).toBe('ru');
  });

  it('kazispace.ai\'s description names only the exams its page lists', () => {
    for (const messages of [en, zh]) {
      expect(messages.home.meta.description).not.toMatch(/Gaokao|CET|Postgraduate|postgraduate|高考|四六级|考研/);
    }
  });

  it('describes the product and names the company behind each site', () => {
    const data = homeStructuredData({ host: 'kazispace.cn', locale: 'zh', title: '标题', description: '简介' });
    const [org, , app] = data!['@graph'];
    expect(org).toMatchObject({ '@type': 'Organization', legalName: '成都卡兹科技有限公司' });
    const intl = homeStructuredData({ host: 'kazispace.ai', locale: 'en', title: 't', description: 'd' });
    expect(intl!['@graph'][0]).toMatchObject({ legalName: 'Kazispace Inc.' });
    expect(app).toMatchObject({ '@type': 'WebApplication', url: 'https://www.kazispace.cn/zh', description: '简介' });
  });

  it('gives both names on the China site, the Chinese one first on its Chinese page, and one name on the other site', () => {
    const names = (host: string, locale: string) =>
      homeStructuredData({ host, locale, title: 'T', description: 'd' })!['@graph'].map((n) => [
        (n as { name: string }).name,
        (n as { alternateName?: unknown }).alternateName,
      ]);
    expect(names('www.kazispace.cn', 'zh')).toEqual([
      ['卡兹空间', ['KaziSpace']],
      ['卡兹空间', ['KaziSpace']],
      ['卡兹空间', ['KaziSpace', 'T']],
    ]);
    expect(names('www.kazispace.cn', 'en')[0]).toEqual(['KaziSpace', ['卡兹空间']]);
    expect(names('kazispace.ai', 'zh')).toEqual([['KaziSpace', undefined], ['KaziSpace', undefined], ['KaziSpace', 'T']]);
    expect(zh.home.china.brand).toBe('卡兹空间');
    // The page titles and the footer contain the ICP filing's name, 卡兹空间, in full.
    expect(zh.home.china.siteName).toBe('卡兹空间 KaziSpace');
    expect(zh.home.china.meta.title).toBe('卡兹空间 KaziSpace — 看得见的英语进步');
    expect(zh.home.meta.title).toContain('KaziSpace');
  });

  it('proves the China site is ours to Baidu, and nothing on any other address', () => {
    expect(verificationTagsFor('www.kazispace.cn')).toEqual({ 'baidu-site-verification': 'codeva-pTJkhh1VWy' }); // pragma: allowlist secret
    for (const host of ['kazispace.ai', PREVIEW, null]) expect(verificationTagsFor(host)).toEqual({});
  });

  it.each([
    ['baidu_verify_codeva-pTJkhh1VWy.html', 'd1339bb58c8b262f08e0119bee0afdbe'], // pragma: allowlist secret
    ['sogousiteverification.txt', 'ZWtPWVddZ8'], // pragma: allowlist secret
    ['shenma-site-verification.txt', 'shenma-site-verification:ff7e42a6e493280066be8271652f3fe5_1798361746'], // pragma: allowlist secret
    ['BingSiteAuth.xml', '<?xml version="1.0"?>\n<users>\n\t<user>267191EA26D6AF5B5271E2667BECC46B</user>\n</users>'], // pragma: allowlist secret
    ['e7abb19b8a615e80e5d35fc90848b2eb.txt', 'e7abb19b8a615e80e5d35fc90848b2eb'], // pragma: allowlist secret
  ])('keeps the verification file %s at the site root, byte for byte, out of the locale redirect', (name, content) => {
    expect(readFileSync(`public/${name}`, 'utf8')).toBe(content);
    expect(new RegExp(`^${config.matcher[0]}$`).test(`/${name}`)).toBe(false);
    expect(new RegExp(`^${config.matcher[0]}$`).test('/zh')).toBe(true);
  });

  it('cannot close its own script tag', () => {
    const out = jsonForScript({ a: '</script><b>' });
    expect(out).not.toContain('<');
    expect(JSON.parse(out)).toEqual({ a: '</script><b>' });
  });
});
