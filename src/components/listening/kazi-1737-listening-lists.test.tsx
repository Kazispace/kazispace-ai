/**
 * @vitest-environment jsdom
 *
 * KAZI-1737, slice 2 — For you and All (kazispace-ui easy-listening.md 0.4, "For you", "All", "Look").
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ recommended: vi.fn(), items: vi.fn(), push: vi.fn() }));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, vars?: Record<string, unknown>) =>
    vars ? `${ns}.${key}:${JSON.stringify(vars)}` : `${ns}.${key}`,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: m.push }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, onClick, ...rest }: { href: string; children: React.ReactNode; onClick?: (e: unknown) => void }) => (
    <a href={href} onClick={onClick} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/lib/fun-listening/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/fun-listening/api')>()),
  getFunListeningRecommended: m.recommended,
  getFunListeningItems: m.items,
}));

import { AllTab } from '@/components/listening/all-tab';
import { ForYouTab } from '@/components/listening/for-you-tab';
import { readAllFilters, resetAllFilters, writeAllFilters } from '@/lib/fun-listening/all-filters';
import { itemTitle, lengthLabel, listeningItemHref, releaseDateLabel } from '@/lib/fun-listening/format';
import type { FunListeningDailyQuote, FunListeningItemCard } from '@/types/fun-listening';

const card = (id: string, over: Partial<FunListeningItemCard> = {}): FunListeningItemCard => ({
  item_id: id,
  kind: 'scene_dialogue',
  title_zh: `标题 ${id}`,
  title_en: `Title ${id}`,
  band_served: 'B1',
  release_date: '2026-12-23',
  duration_ms: 150_000,
  ai_generated: true,
  done: false,
  ...over,
});

const quote = (id: string, form = 'verbatim'): FunListeningDailyQuote => ({
  item_id: id,
  release_date: '2026-12-23',
  level: 'B1',
  quote: { en: 'Well begun is half done.', zh: '良好的开端是成功的一半。' },
  attribution: { author: 'Aristotle', work: 'Politics', form },
});

let container: HTMLDivElement;
let root: Root;
let observed: IntersectionObserverCallback | null = null;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  m.recommended.mockReset();
  m.items.mockReset();
  m.push.mockReset();
  resetAllFilters();
  observed = null;
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: IntersectionObserverCallback) {
        observed = cb;
      }
      observe() {}
      disconnect() {}
    }
  );
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`);
const flush = () => act(async () => new Promise((r) => setTimeout(r, 0)));

async function render(node: React.ReactNode) {
  await act(async () => root.render(node));
  await flush();
}

describe('formatting', () => {
  it('titles follow the app language, the other one when missing', () => {
    expect(itemTitle({ title_zh: '点咖啡', title_en: 'Ordering coffee' }, 'zh')).toBe('点咖啡');
    expect(itemTitle({ title_zh: '点咖啡', title_en: 'Ordering coffee' }, 'en')).toBe('Ordering coffee');
    expect(itemTitle({ title_zh: null, title_en: 'Ordering coffee' }, 'zh')).toBe('Ordering coffee');
    expect(itemTitle({ title_zh: '点咖啡', title_en: null }, 'ru')).toBe('点咖啡');
  });

  it('the length in whole minutes, at least 1; the date as given', () => {
    expect(lengthLabel(150_000, 'en')).toMatch(/^3\s?min/);
    expect(lengthLabel(10_000, 'en')).toMatch(/^1\s?min/);
    expect(releaseDateLabel('2026-12-23', 'en')).toBe('December 23, 2026');
    expect(releaseDateLabel('2026-12-23', 'zh')).toBe('2026年12月23日');
  });

  it('a card opens its page, the id keeping its slash, with the tab Back returns to', () => {
    expect(listeningItemHref('zh', '2026-12-23/sd-01', 'all')).toBe('/zh/listening/item/2026-12-23/sd-01?from=all');
  });
});

describe('For you', () => {
  it('asks with the level, one section per kind in the server order, quotes last', async () => {
    m.recommended.mockResolvedValue({
      success: true,
      data: {
        band: 'B1',
        sections: [
          { kind: 'life_explainer', items: [card('a/1', { kind: 'life_explainer' })] },
          { kind: 'scene_dialogue', items: [card('a/2'), card('a/3')] },
        ],
        daily_quotes: [quote('q/1'), { ...quote('q/2', 'adapted'), listened: true }, quote('q/3')],
      },
    });
    await render(<ForYouTab locale="en" band="B1" />);
    expect(m.recommended).toHaveBeenCalledWith('B1');
    const titles = Array.from(container.querySelectorAll('h2')).map((h) => h.textContent);
    expect(titles).toEqual(['listening.kind.explainer', 'listening.kind.scene', 'listening.kind.quote']);
    expect(q('listening-section-scene_dialogue')?.querySelectorAll('a[data-testid^="listening-card-"]')).toHaveLength(2);
    expect(q('listening-card-a/2')?.getAttribute('href')).toBe('/en/listening/item/a/2?from=recommended');
    expect(q('listening-card-a/2')?.textContent).toContain('Title a/2');
    expect(q('listening-quote-q/1')?.textContent).toContain('Well begun is half done.');
    expect(q('listening-quote-q/1')?.textContent).toContain('良好的开端是成功的一半。');
    expect(q('listening-quote-q/1')?.textContent).toContain('December 23, 2026');
    expect(q('listening-quote-q/1')?.textContent).not.toContain('listening.done');
    // the status beside every item, quotes too (KAZI-1737 comment 19014)
    expect(q('listening-quote-q/1')?.querySelector('[data-testid="listening-quote-listened"]')).toBeNull();
    expect(q('listening-quote-q/2')?.querySelector('[data-testid="listening-quote-listened"]')?.textContent).toBe('listening.listened');
    expect(q('listening-quote-q/2')?.querySelector('[data-testid="listening-quote-source"]')?.textContent).toBe(
      'listening.attribution.adapted Aristotle, Politics'
    );
    expect(q('listening-section-quote')?.textContent).not.toContain('common.seeAll');
  });

  it('a level the item does not have: the nearest one, with the note; a dictation never has the note', async () => {
    m.recommended.mockResolvedValue({
      success: true,
      data: {
        band: 'C1',
        sections: [
          { kind: 'scene_dialogue', items: [card('a/1', { band_served: 'B2' })] },
          { kind: 'dictation', items: [card('d/1', { kind: 'dictation', band_served: 'B1' })] },
        ],
        daily_quotes: [],
      },
    });
    await render(<ForYouTab locale="en" band="C1" />);
    expect(q('listening-card-a/1')?.querySelector('[data-testid="listening-card-fallback"]')?.textContent).toBe(
      'listening.bandFallback:{"band":"C1"}'
    );
    expect(q('listening-card-d/1')?.querySelector('[data-testid="listening-card-fallback"]')).toBeNull();
    expect(q('listening-card-d/1')?.querySelector('[data-testid="listening-card-band"]')?.textContent).toBe('B1');
    expect(q('listening-section-quote')).toBeNull();
  });

  it('See all: All with that kind and the level filter back at All', async () => {
    writeAllFilters({ kind: null, band: 'A2' });
    m.recommended.mockResolvedValue({
      success: true,
      data: { band: 'B1', sections: [{ kind: 'dictation', items: [card('d/1', { kind: 'dictation' })] }], daily_quotes: [] },
    });
    await render(<ForYouTab locale="zh" band="B1" />);
    await act(async () => (q('listening-see-all-dictation') as HTMLAnchorElement).click());
    expect(readAllFilters()).toEqual({ kind: 'dictation', band: null });
    expect(m.push).toHaveBeenCalledWith('/zh/listening/all');
  });

  it('a kind with nothing has no section; nothing at all: the done line and one button to All; quotes still last', async () => {
    m.recommended.mockResolvedValue({
      success: true,
      data: { band: 'B1', sections: [{ kind: 'scene_dialogue', items: [] }], daily_quotes: [quote('q/1')] },
    });
    await render(<ForYouTab locale="en" band="B1" />);
    expect(q('listening-section-scene_dialogue')).toBeNull();
    expect(q('listening-recommended-done')?.textContent).toContain('listening.recommended.done');
    expect(q('listening-section-quote')).not.toBeNull();
    const go = q('listening-recommended-go-all') as HTMLButtonElement;
    expect(go.className).toContain('from-radio-accent-start');
    await act(async () => go.click());
    expect(readAllFilters()).toEqual({ kind: null, band: null });
    expect(m.push).toHaveBeenCalledWith('/en/listening/all');
  });

  it('waits for the level; a failure shows the region error and asks again', async () => {
    await render(<ForYouTab locale="en" band={null} />);
    expect(m.recommended).not.toHaveBeenCalled();
    expect(q('listening-loading')).not.toBeNull();
    m.recommended.mockResolvedValueOnce({ success: false, errorCode: 'NETWORK_ERROR' }).mockResolvedValueOnce({
      success: true,
      data: { band: 'B1', sections: [], daily_quotes: [] },
    });
    await render(<ForYouTab locale="en" band="B1" />);
    await act(async () => (q('listening-recommended-error')?.querySelector('button') as HTMLButtonElement).click());
    await flush();
    expect(m.recommended).toHaveBeenCalledTimes(2);
    expect(q('listening-recommended-done')).not.toBeNull();
  });
});

describe('All', () => {
  const page = (items: FunListeningItemCard[], next: string | null = null) => ({
    success: true,
    data: { items, next_cursor: next },
  });

  it('newest first as served, kind on each card, done marked; both filters start at All', async () => {
    m.items.mockResolvedValue(page([card('a/1', { done: true }), card('d/1', { kind: 'dictation' })]));
    await render(<AllTab locale="en" band="B1" />);
    expect(m.items).toHaveBeenCalledWith({ kind: null, band: null, cursor: null });
    expect(q('listening-filter-kind-all')?.getAttribute('aria-pressed')).toBe('true');
    expect(q('listening-filter-band-all')?.getAttribute('aria-pressed')).toBe('true');
    expect(q('listening-card-a/1')?.textContent).toContain('listening.kind.scene');
    expect(q('listening-card-a/1')?.querySelector('[data-testid="listening-card-done"]')).not.toBeNull();
    expect(q('listening-card-d/1')?.querySelector('[data-testid="listening-card-done"]')).toBeNull();
    expect(q('listening-card-d/1')?.getAttribute('href')).toBe('/en/listening/item/d/1?from=all');
  });

  it('status at the right of the title: answered wins over listened; nothing when neither', async () => {
    m.items.mockResolvedValue(
      page([card('a/1', { done: true, listened: true }), card('a/2', { listened: true }), card('a/3')])
    );
    await render(<AllTab locale="en" band="B1" />);
    const status = (id: string) => ({
      done: q(`listening-card-${id}`)?.querySelector('[data-testid="listening-card-done"]')?.textContent ?? null,
      listened: q(`listening-card-${id}`)?.querySelector('[data-testid="listening-card-listened"]')?.textContent ?? null,
    });
    expect(status('a/1')).toEqual({ done: 'listening.done', listened: null });
    expect(status('a/2')).toEqual({ done: null, listened: 'listening.listened' });
    expect(status('a/3')).toEqual({ done: null, listened: null });
  });

  it('the kind row has the three practice kinds only; choosing asks again and is kept', async () => {
    m.items.mockResolvedValue(page([]));
    await render(<AllTab locale="en" band="B1" />);
    const kinds = Array.from(q('listening-filter-kind')!.querySelectorAll('button')).map((b) => b.textContent);
    expect(kinds).toEqual(['listening.filter.all', 'listening.kind.scene', 'listening.kind.explainer', 'listening.kind.dictation']);
    const bands = Array.from(q('listening-filter-band')!.querySelectorAll('button')).map((b) => b.textContent);
    expect(bands).toEqual(['listening.filter.all', 'A2', 'B1', 'B2', 'C1']);
    await act(async () => (q('listening-filter-kind-life_explainer') as HTMLButtonElement).click());
    await flush();
    await act(async () => (q('listening-filter-band-C1') as HTMLButtonElement).click());
    await flush();
    expect(m.items).toHaveBeenLastCalledWith({ kind: 'life_explainer', band: 'C1', cursor: null });
    expect(readAllFilters()).toEqual({ kind: 'life_explainer', band: 'C1' });
    expect(q('listening-all-empty')?.textContent).toBe('listening.all.empty');
  });

  it('never says a level is missing: the answer is the default or the filter level, not the picked one (#395 review)', async () => {
    // Picked C1, the server's default B1: with no filter and with the B1 filter, cards come back at B1.
    m.items.mockResolvedValue(page([card('a/1', { band_served: 'B1' })]));
    await render(<AllTab locale="en" band="C1" />);
    expect(q('listening-card-a/1')?.querySelector('[data-testid="listening-card-band"]')?.textContent).toBe('B1');
    expect(q('listening-card-a/1')?.querySelector('[data-testid="listening-card-fallback"]')).toBeNull();
    await act(async () => (q('listening-filter-band-B1') as HTMLButtonElement).click());
    await flush();
    expect(q('listening-card-a/1')?.querySelector('[data-testid="listening-card-fallback"]')).toBeNull();
  });

  it('opens with the filters For you set', async () => {
    writeAllFilters({ kind: 'dictation', band: null });
    m.items.mockResolvedValue(page([]));
    await render(<AllTab locale="en" band="B1" />);
    expect(m.items).toHaveBeenCalledWith({ kind: 'dictation', band: null, cursor: null });
    expect(q('listening-filter-kind-dictation')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('pages of 20 as the user scrolls; a failed page offers states.retry', async () => {
    m.items
      .mockResolvedValueOnce(page([card('a/1')], 'c2'))
      .mockResolvedValueOnce({ success: false, errorCode: 'NETWORK_ERROR' })
      .mockResolvedValueOnce(page([card('a/2')], null));
    await render(<AllTab locale="en" band="B1" />);
    await act(async () => observed?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    await flush();
    expect(m.items).toHaveBeenLastCalledWith({ kind: null, band: null, cursor: 'c2' });
    expect(q('listening-card-a/1')).not.toBeNull();
    await act(async () => (q('listening-all-more-retry') as HTMLButtonElement).click());
    await act(async () => observed?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    await flush();
    expect(m.items).toHaveBeenCalledTimes(3);
    expect(q('listening-card-a/2')).not.toBeNull();
  });

  it('the first page fails: the region error, which asks again', async () => {
    m.items.mockResolvedValueOnce({ success: false, status: 422, errorCode: 'fl_invalid_kind' }).mockResolvedValueOnce(page([card('a/1')]));
    await render(<AllTab locale="en" band="B1" />);
    await act(async () => (q('listening-all-error')?.querySelector('button') as HTMLButtonElement).click());
    await flush();
    expect(q('listening-card-a/1')).not.toBeNull();
  });
});
