/**
 * @vitest-environment jsdom
 */
/** KAZI-1807 (kazispace-ui Homepage 0.11, D87): the China site's articles, open without an account. */
import { act } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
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
import { chinaDay, loadArticles } from '@/lib/guide';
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
    const [status, body] = answers[url.slice(API.length)] ?? [404, { detail: { error_code: 'article_not_found' } }];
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

  it.each([
    [502, {}],
    // What a backend without these routes answers, for example after a rollback.
    [404, { detail: 'Not Found' }],
  ])('a backend that cannot serve them (%i) is an error, not "not found": search engines would drop the page', async (status, body) => {
    answers = { '': [status, body], '/kaoyan': [status, body] };
    await expect(article('kaoyan')).rejects.toThrow(String(status));
    await expect(column()).rejects.toThrow(String(status));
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

describe('when the articles cannot be read', () => {
  const urls = async () => (await sitemap()).map((e) => e.url.replace('https://www.kazispace.cn', ''));

  it('the homepage and the sitemap show the last list for an hour, ask again after half a minute, and it is logged', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 86_400_000 });
    await loadArticles();
    answers[''] = [502, {}];
    fetched.mockClear();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await home()).toContain('/zh/guide/kaoyan');
    expect(await urls()).toContain('/zh/guide/kaoyan');
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 31_000);
    await home();
    expect(fetched).toHaveBeenCalledTimes(2);
    vi.setSystemTime(Date.now() + 3600_000);
    expect(await home()).not.toContain('home-articles');
    // The sitemap still answers, with the homepages.
    expect(await urls()).toEqual(['/zh', '/en']);
    answers[''] = [200, { items: [CARD] }];
    vi.setSystemTime(Date.now() + 31_000);
    expect(await home()).toContain('/zh/guide/kaoyan');
    logged.mockRestore();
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

  const html = (text: string) => renderToStaticMarkup(<ArticleBody text={text} />);

  it('bold works next to Chinese punctuation, without a space', () => {
    const out = html('**重点：**先开口再纠错。他说**“先听懂”**再说。');
    expect(out).toContain('<strong>重点：</strong>先开口再纠错。他说<strong>“先听懂”</strong>再说。');
  });

  it('a bare address ends where the Chinese begins', () => {
    const out = html('打开 https://www.kazispace.cn/zh，里面有**练习**。（www.kazispace.cn）看完再来');
    expect(out).toMatch(/href="https:\/\/www\.kazispace\.cn\/zh"[^>]*>https:\/\/www\.kazispace\.cn\/zh<\/a>，里面有<strong>练习<\/strong>。（/);
    expect(out).toMatch(/href="http:\/\/www\.kazispace\.cn"[^>]*>www\.kazispace\.cn<\/a>）看完再来/);
    for (const whole of ['[看这里](https://a.example/中文)', '<https://a.example/中文>']) {
      expect(html(whole)).toContain(`href="https://a.example/${encodeURI('中文')}"`);
    }
    expect(html('见 https://a.example/x?a=1 吧')).toContain('href="https://a.example/x?a=1"');
  });

  it('a table is drawn and a picture is not', () => {
    const out = html('| 级别 | 词汇 |\n| --- | --- |\n| B1 | 3000 |\n\n![图](https://a.example/x.png)');
    expect(out).toContain('<table');
    expect(out).not.toContain('<img');
  });

  it('dates are the day in China', () => {
    expect(chinaDay('2026-12-26T15:59:00Z')).toBe('2026-12-26');
    expect(chinaDay('2026-12-26T16:00:00Z')).toBe('2026-12-27');
  });
});

describe('the column\'s name', () => {
  /** One page load: the server's HTML, its script as the browser runs it, then React taking over. */
  async function visit(): Promise<string> {
    vi.resetModules();
    delete (window as { __kaziGuideName?: number }).__kaziGuideName;
    const { ColumnName } = await import('@/components/guide/column-name');
    const page = (
      <>
        <ColumnName />|<ColumnName />
      </>
    );
    const box = document.createElement('div');
    const { window: browser } = globalThis;
    vi.stubGlobal('window', undefined);
    box.innerHTML = renderToString(page);
    vi.stubGlobal('window', browser);
    const names = () => Array.from(box.querySelectorAll('[data-testid="column-name"]')).map((n) => n.textContent!.split('.').pop()).join('|');
    // What the server writes is always the first name.
    expect(names()).toBe('name1|name1');
    // innerHTML does not run scripts, so they are run here, in order, as the browser does while it reads the page.
    box.querySelectorAll('script').forEach((script) => {
      new Function('document', script.textContent!)({ currentScript: script });
    });
    const painted = names();
    const complaints = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const root = await act(async () => hydrateRoot(box, page));
    // React keeps the name that was painted.
    expect(names()).toBe(painted);
    expect(complaints).not.toHaveBeenCalled();
    complaints.mockRestore();
    act(() => root.unmount());
    return painted;
  }

  it('is the next one on each visit, the same everywhere, and there before React starts', async () => {
    window.localStorage.clear();
    const seen = [];
    for (let i = 0; i < 5; i += 1) seen.push(await visit());
    expect(seen).toEqual(['name1|name1', 'name2|name2', 'name3|name3', 'name4|name4', 'name1|name1']);
    window.localStorage.setItem('kazi_guide_name', 'junk');
    expect(await visit()).toBe('name1|name1');
  });

  it('opened from another page of the site, where no script runs, it is this visit\'s name', async () => {
    (window as { __kaziGuideName?: number }).__kaziGuideName = 2;
    const { ColumnName } = await import('@/components/guide/column-name');
    const box = document.createElement('div');
    const root = createRoot(box);
    await act(async () => root.render(<ColumnName />));
    expect(box.querySelector('span')!.textContent).toContain('name3');
    act(() => root.unmount());
  });
});
