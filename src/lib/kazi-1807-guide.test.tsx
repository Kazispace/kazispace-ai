/**
 * @vitest-environment jsdom
 */
/** KAZI-1807 (kazispace-ui Homepage 0.11, D87): the China site's articles, open without an account. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let host = 'www.kazispace.cn';
vi.mock('next/headers', () => ({ headers: () => new Headers({ host }) }));
vi.mock('next-intl', () => ({ useTranslations: (ns: string) => (key: string) => `${ns}.${key}` }));
vi.mock('next-intl/server', () => ({
  setRequestLocale: () => undefined,
  getTranslations: async ({ namespace }: { namespace: string }) => (key: string, values?: Record<string, unknown>) =>
    `${namespace}.${key}${values ? `(${Object.values(values).join('|')})` : ''}`,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/zh/guide',
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));
vi.mock('@/components/locale/locale-switcher', () => ({ LocaleSwitcher: () => <i>switcher</i> }));

import ArticlePage, { generateMetadata as articleMetadata } from '@/app/[locale]/guide/[slug]/page';
import GuideNotFound from '@/app/[locale]/guide/not-found';
import GuidePage, { generateMetadata as columnMetadata } from '@/app/[locale]/guide/page';
import PreviewPage, { metadata as previewMetadata } from '@/app/[locale]/guide/preview/[token]/page';
import LocaleHome from '@/app/[locale]/page';
import sitemap from '@/app/sitemap';
import { ArticleBody } from '@/components/guide/article-body';
import { Homepage } from '@/components/home/homepage';
import { chinaDay } from '@/lib/guide';
import middleware from '@/middleware';

const CARD = { slug: 'kaoyan', title: '复试口语', summary: '一句话', published_at: '2026-12-26T01:00:00Z', updated_at: '2026-12-26T17:00:00Z' };
const ARTICLE = { ...CARD, body: '开头\n\n## 小标题\n\n- 一条\n\n<script>alert(1)</script>' };
const API = 'https://api.kazispace.cn/api/v1/public/articles';

let answers: Record<string, [number, unknown]>;
const fetched = vi.fn();
beforeEach(() => {
  host = 'www.kazispace.cn';
  answers = { '': [200, { items: [CARD] }], '/kaoyan': [200, ARTICLE], '/preview/1-2-ab': [200, { ...ARTICLE, title: '草稿' }] };
  fetched.mockReset();
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    fetched(url, init);
    const [status, body] = answers[url.slice(API.length)] ?? [404, {}];
    return new Response(JSON.stringify(body), { status });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The homepage as its page asks for it. `Homepage` is async, which the static renderer cannot wait for by itself. */
async function home(locale = 'zh') {
  const page = await LocaleHome({ params: { locale } });
  const [, homepage] = page.props.children;
  return renderToStaticMarkup(await Homepage(homepage.props));
}
const column = (locale = 'zh') => GuidePage({ params: { locale } });
const article = (slug: string, locale = 'zh') => ArticlePage({ params: { locale, slug } });
const preview = (token: string) => PreviewPage({ params: { locale: 'zh', token } });

describe('the pages', () => {
  it('the column lists what is published, asked for on every request', async () => {
    const out = renderToStaticMarkup(await column());
    expect(out).toContain('href="/zh/guide/kaoyan"');
    expect(out).toContain('一句话');
    expect(out).toContain('home.china.articles.name1');
    expect(out).toContain('蜀ICP备');
    expect(out).not.toContain('switcher');
    expect(fetched).toHaveBeenCalledWith(API, { cache: 'no-store' });
    const meta = await columnMetadata({ params: { locale: 'zh' } });
    expect(meta.robots).toBeUndefined();
    expect(meta.title).toBe('home.china.articles.metaTitle | home.china.siteName');
  });

  it('an empty column says so and stays out of search', async () => {
    answers[''] = [200, { items: [] }];
    expect(renderToStaticMarkup(await column())).toContain('home.china.articles.empty');
    expect((await columnMetadata({ params: { locale: 'zh' } })).robots).toEqual({ index: false });
  });

  it('an article: its text, its day in China, the way to start, and its own address and title for search', async () => {
    const out = renderToStaticMarkup(await article('kaoyan'));
    expect(out).toMatch(/<h1[^>]*>复试口语<\/h1>/);
    expect(out).toMatch(/<h2[^>]*>小标题<\/h2>/);
    expect(out).toContain('home.china.articles.updated(2026-12-27)');
    expect(out).toContain('mode=signup');
    expect(out).toContain('"@type":"Article"');
    expect(out).not.toContain('<script>alert');
    expect(await articleMetadata({ params: { locale: 'zh', slug: 'kaoyan' } })).toMatchObject({
      title: '复试口语 | home.china.siteName',
      description: '一句话',
      alternates: { canonical: 'https://www.kazispace.cn/zh/guide/kaoyan' },
    });
  });

  it('what is not published is not found, and nothing but a plain name is asked for', async () => {
    await expect(article('draft')).rejects.toThrow('NOT_FOUND');
    fetched.mockClear();
    await expect(article('../../internal')).rejects.toThrow('NOT_FOUND');
    await expect(preview('..%2f')).rejects.toThrow('NOT_FOUND');
    expect(fetched).not.toHaveBeenCalled();
    expect(renderToStaticMarkup(await GuideNotFound())).toContain('home.china.articles.notFound');
  });

  it('a backend that is down is an error, not "not found": search engines would drop the page', async () => {
    answers = { '': [502, {}], '/kaoyan': [502, {}] };
    await expect(article('kaoyan')).rejects.toThrow('502');
    await expect(column()).rejects.toThrow('502');
    await expect(sitemap()).rejects.toThrow('502');
  });

  it('the preview shows the working copy, says so, and stays out of search', async () => {
    const out = renderToStaticMarkup(await preview('1-2-ab'));
    expect(out).toContain('草稿');
    expect(out).toContain('home.china.articles.preview');
    expect(renderToStaticMarkup(await article('kaoyan'))).not.toContain('home.china.articles.preview');
    expect(previewMetadata).toMatchObject({ robots: { index: false, follow: false }, referrer: 'no-referrer' });
    await expect(preview('1-2-cd')).rejects.toThrow('NOT_FOUND');
  });

  it('kazispace.ai has none of them and asks for nothing', async () => {
    host = 'kazispace.ai';
    await expect(column()).rejects.toThrow('NOT_FOUND');
    await expect(article('kaoyan')).rejects.toThrow('NOT_FOUND');
    await expect(preview('1-2-ab')).rejects.toThrow('NOT_FOUND');
    await sitemap();
    expect(await home()).not.toContain('home-articles');
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe('the homepage', () => {
  it('shows the three newest right after the hero, with a link in the footer', async () => {
    answers[''] = [200, { items: ['a', 'b', 'c', 'd'].map((slug) => ({ ...CARD, slug })) }];
    const out = await home();
    expect(out.indexOf('home-cover')).toBeLessThan(out.indexOf('data-testid="home-articles"'));
    expect(out.indexOf('data-testid="home-articles"')).toBeLessThan(out.indexOf('id="features"'));
    expect(out).toContain('>home.china.articles.section</h2>');
    expect(out).toContain('/zh/guide/c');
    expect(out).not.toContain('/zh/guide/d');
    expect(out).toContain('home-articles-link');
  });

  it('looks like news: a megaphone, the day in China, and 新 for a week', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-03T00:00:00Z') });
    const days = { a: '2027-01-01T17:00:00Z', b: '2026-12-20T01:00:00Z' };
    answers[''] = [200, { items: Object.entries(days).map(([slug, published_at]) => ({ ...CARD, slug, published_at })) }];
    const out = await home();
    const at = out.indexOf('data-testid="home-articles"');
    const news = out.slice(at, out.indexOf('</section>', at));
    expect(news).toContain('lucide-megaphone');
    expect(news).toContain('>1月2日</time>');
    expect(news).toContain('>2026年12月20日</time>');
    expect(news.match(/article-new/g)).toHaveLength(1);
  });

  it('is whole without them: none published, another language, or a backend that is down or slow', async () => {
    answers[''] = [200, { items: [] }];
    expect(await home()).not.toContain('home-articles');
    expect(await home('en')).not.toContain('home-articles');
    answers[''] = [502, {}];
    const down = await home();
    expect(down).not.toContain('home-articles');
    expect(down).toContain('id="features"');
    vi.useFakeTimers();
    vi.stubGlobal('fetch', () => new Promise(() => undefined));
    const slow = home();
    await vi.advanceTimersByTimeAsync(1500);
    expect(await slow).toContain('id="features"');
  });
});

describe('addresses', () => {
  const go = (path: string, cookie = '', h = 'www.kazispace.cn') => {
    const res = middleware(new NextRequest(`https://${h}${path}`, { headers: { host: h, cookie } }));
    const to = res.headers.get('location');
    return to ? new URL(to).pathname + new URL(to).search : null;
  };

  it('open without an account, in Chinese, whatever language was picked', () => {
    const picked = 'kazi_locale_manual=1; kazi_preferred_locale=en; kazi_profile_language=en';
    for (const path of ['/zh/guide', '/zh/guide/kaoyan', '/zh/guide/preview/1-2-ab']) {
      expect(go(path)).toBeNull();
      expect(go(path, picked)).toBeNull();
    }
    expect(go('/en/guide/kaoyan?x=1')).toBe('/zh/guide/kaoyan?x=1');
    expect(go('/guide')).toBe('/zh/guide');
    expect(go('/zh/guidebook')).toBe('/zh/login?redirect=%2Fzh%2Fguidebook');
  });

  it('on kazispace.ai the address is not redirected: the page says "not found"', () => {
    expect(go('/en/guide', '', 'kazispace.ai')).toBeNull();
  });
});

describe('the text of an article', () => {
  it('keeps HTML as text and drops unsafe links', () => {
    const out = renderToStaticMarkup(
      <ArticleBody text={'# 大标题\n\n<img src=x onerror=a>\n\n[坏](javascript:alert(1)) [外](https://a.example) [内](/zh/guide)'} />
    );
    expect(out).not.toContain('<img');
    expect(out).not.toContain('javascript:');
    expect(out).not.toContain('<h1');
    expect(out).toMatch(/href="https:\/\/a\.example" target="_blank" rel="noopener noreferrer"/);
    expect(out).toMatch(/href="\/zh\/guide" class/);
  });

  it('dates are the day in China', () => {
    expect(chinaDay('2026-12-26T15:59:00Z')).toBe('2026-12-26');
    expect(chinaDay('2026-12-26T16:00:00Z')).toBe('2026-12-27');
  });
});

describe('the column\'s name', () => {
  /** One page load. */
  async function visit(): Promise<string> {
    vi.resetModules();
    const { ColumnName } = await import('@/components/guide/column-name');
    // What the server writes is always the first name.
    expect(renderToStaticMarkup(<ColumnName />)).toContain('home.china.articles.name1');
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const box = document.createElement('div');
    const root = createRoot(box);
    await act(async () =>
      root.render(
        <>
          <ColumnName />|<ColumnName />
        </>
      )
    );
    const text = box.textContent!.replaceAll('home.china.articles.', '');
    act(() => root.unmount());
    return text;
  }

  it('is the next one on each visit, the same everywhere on the page', async () => {
    window.localStorage.clear();
    const seen = [];
    for (let i = 0; i < 5; i += 1) seen.push(await visit());
    expect(seen).toEqual(['name1|name1', 'name2|name2', 'name3|name3', 'name4|name4', 'name1|name1']);
    window.localStorage.setItem('kazi_guide_name', 'junk');
    expect(await visit()).toBe('name1|name1');
  });
});
