/**
 * KAZI-1807 (kazispace-ui Homepage 0.11, D87): the China site's articles, open without an account. Operators write
 * them on the ops site; the backend serves what is published, and these pages ask it on every request, so an edit
 * is live without a release.
 */
import { chinaApiBase } from '@/lib/region/directory';
import type { HomepageSite } from '@/lib/homepage-site';

export const GUIDE_SEGMENT = 'guide';
/** The column's one address: the articles are in Chinese only. */
export const GUIDE_PATH = `/zh/${GUIDE_SEGMENT}`;
export const articlePath = (slug: string) => `${GUIDE_PATH}/${slug}`;

export interface ArticleCard {
  slug: string;
  title: string;
  summary: string;
  /** `2026-12-27T09:00:00Z`. Null in the preview of an article that was never published. */
  published_at: string | null;
  updated_at: string;
}
export interface Article extends ArticleCard {
  body: string;
}

export function showsArticles(site: HomepageSite, locale: string): boolean {
  return site === 'cn' && locale === 'zh';
}

/**
 * What the backend answered; null when it says there is no such article; throws when it did not answer properly.
 * A backend without these routes answers 404 as well, and that is a failure: "not found" makes search engines drop
 * the page.
 */
async function read<T>(path: string, timeoutMs: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Not an AbortSignal: with one, Next.js would ask twice for a page and its metadata.
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The articles took too long')), timeoutMs);
  });
  try {
    const res = await Promise.race([
      fetch(`${chinaApiBase()}/api/v1/public/articles${path}`, { cache: 'no-store' }),
      late,
    ]);
    if (res.status === 404) {
      const refusal = await Promise.race([res.json().catch(() => null), late]);
      if (refusal?.detail?.error_code === 'article_not_found') return null;
    }
    if (!res.ok) throw new Error(`The articles answered ${res.status}`);
    return (await Promise.race([res.json(), late])) as T;
  } finally {
    clearTimeout(timer);
  }
}

/** The last good list, one per server process, for the pages that must not fail with the backend. */
interface LastList {
  items: ArticleCard[];
  at: number;
  failedAt: number;
}
const shared = globalThis as { __kaziArticles?: LastList };
const lastList: LastList = (shared.__kaziArticles ??= { items: [], at: -Infinity, failedAt: -Infinity });
const COPY_FOR_MS = 3600_000;
const ASK_AGAIN_AFTER_MS = 30_000;

/** Everything published, newest first. */
export async function loadArticles(timeoutMs = 8000): Promise<ArticleCard[]> {
  const data = await read<{ items: ArticleCard[] }>('', timeoutMs);
  if (!Array.isArray(data?.items)) throw new Error('The articles answered without a list');
  Object.assign(lastList, { items: data.items, at: Date.now(), failedAt: -Infinity });
  return data.items;
}

/**
 * The same for the homepage and the sitemap, which are whole without the articles: never throws. When the backend
 * cannot be read this is the last good list, for an hour, then none; and it is not asked again for half a minute,
 * so a slow backend does not slow every visit.
 */
export async function loadArticlesOrLast(timeoutMs?: number): Promise<ArticleCard[]> {
  if (Date.now() - lastList.failedAt >= ASK_AGAIN_AFTER_MS) {
    try {
      return await loadArticles(timeoutMs);
    } catch (error) {
      lastList.failedAt = Date.now();
      console.error('[guide] the articles could not be read', error);
    }
  }
  return Date.now() - lastList.at < COPY_FOR_MS ? lastList.items : [];
}

export async function loadArticle(slug: string): Promise<Article | null> {
  return /^[a-z0-9-]{1,80}$/.test(slug) ? read<Article>(`/${slug}`, 8000) : null;
}

/** The copy being worked on, behind the ops site's signed link. */
export async function loadPreview(token: string): Promise<Article | null> {
  return /^[a-z0-9-]{1,200}$/.test(token) ? read<Article>(`/preview/${token}`, 8000) : null;
}

/** The day in China, `2026-12-27`: the server may run in another time zone. */
export function chinaDay(iso: string): string {
  return new Date(Date.parse(iso) + 8 * 3600_000).toISOString().slice(0, 10);
}
