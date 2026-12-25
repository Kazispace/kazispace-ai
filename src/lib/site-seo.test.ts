import { describe, expect, it } from 'vitest';

import { homeStructuredData, jsonForScript, robotsFor, siteOrigin, sitemapFor } from '@/lib/site-seo';

const PREVIEW = 'owen--kazispace.netlify.app';

describe('what search engines are given', () => {
  it('names the canonical host for the China site, and the request host otherwise', () => {
    expect(siteOrigin('kazispace.cn')).toBe('https://www.kazispace.cn');
    expect(siteOrigin('www.kazispace.cn:443')).toBe('https://www.kazispace.cn');
    expect(siteOrigin('kazispace.ai')).toBe('https://kazispace.ai');
    expect(siteOrigin(null)).toBeNull();
  });

  it('lets crawlers in on production and points them at the sitemap', () => {
    expect(robotsFor('www.kazispace.cn')).toEqual({
      rules: { userAgent: '*', allow: '/', disallow: '/api/' },
      sitemap: 'https://www.kazispace.cn/sitemap.xml',
    });
    expect(robotsFor('kazispace.ai').sitemap).toBe('https://kazispace.ai/sitemap.xml');
  });

  it('keeps previews out of search', () => {
    expect(robotsFor(PREVIEW)).toEqual({ rules: { userAgent: '*', disallow: '/' } });
    expect(sitemapFor(PREVIEW)).toEqual([]);
  });

  it('lists the homepage in every language, and nothing behind sign-in', () => {
    expect(sitemapFor('www.kazispace.cn').map((e) => e.url).sort()).toEqual(
      ['en', 'kk', 'ru', 'uz', 'zh'].map((l) => `https://www.kazispace.cn/${l}`)
    );
  });

  it('describes the product and names the company behind each site', () => {
    const data = homeStructuredData({ host: 'kazispace.cn', locale: 'zh', title: '标题', description: '简介' });
    const [org, , app] = data!['@graph'];
    expect(org).toMatchObject({ '@type': 'Organization', legalName: '成都卡兹科技有限公司' });
    const intl = homeStructuredData({ host: 'kazispace.ai', locale: 'en', title: 't', description: 'd' });
    expect(intl!['@graph'][0]).toMatchObject({ legalName: 'Kazispace Inc.' });
    expect(app).toMatchObject({ '@type': 'WebApplication', url: 'https://www.kazispace.cn/zh', description: '简介' });
  });

  it('cannot close its own script tag', () => {
    const out = jsonForScript({ a: '</script><b>' });
    expect(out).not.toContain('<');
    expect(JSON.parse(out)).toEqual({ a: '</script><b>' });
  });
});
