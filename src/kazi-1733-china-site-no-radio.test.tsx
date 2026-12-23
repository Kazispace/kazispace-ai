/**
 * @vitest-environment jsdom
 *
 * KAZI-1733 (kazispace-ui D70; Navigation, "The China site"; live-room.md, "On the China site"): the China
 * site (the web app on the China domain) does not offer the personal radio. Live Room's card is on Scenes and
 * its screens go back there, and Me's clearing row says nothing about the radio.
 *
 * Since KAZI-1737 (D72): five destinations on every site, Exam · Listening · Scenes · Messages · Me, with no
 * Radio item anywhere (the radio is Listening's Radio tab, international site only), and every China-site radio
 * address opens Listening. ❌ Former (KAZI-1733): four destinations on the China site; radio addresses opened the
 * blank coming-soon screen (D72 (4); ❌ before that, D70: Exam).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PREVIEW_SITE_KEY, radioOffered, useChinaSite } from '@/lib/china-site';
import { TOP_LEVEL_DESTINATIONS } from '@/lib/top-level-nav';
import { liveHomeHref } from '@/lib/radio/routes';

const pathnameRef = vi.hoisted(() => ({ value: '/zh/scenes' }));
vi.mock('next/navigation', () => ({ usePathname: () => pathnameRef.value }));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => `nav.${key}` }));
vi.mock('@/lib/perf/nav-intent', () => ({ markNavIntent: () => {} }));
vi.mock('@/lib/store', () => ({
  useUIStore: (select: (s: { isTelegramMiniApp: boolean }) => unknown) => select({ isTelegramMiniApp: false }),
}));

import { BottomTabBar } from '@/components/navigation/bottom-tab-bar';

async function redirectOf(url: string): Promise<{ status: number; location: string | null }> {
  const { default: middleware } = await import('@/middleware');
  // The middleware reads the site from the Host header, as behind the CDN.
  const res = middleware(new NextRequest(url, { headers: { host: new URL(url).host } }));
  const location = res.headers.get('location');
  return { status: res.status, location: location ? new URL(location).pathname : null };
}

function setSearch(search: string) {
  window.history.replaceState(null, '', `/zh/scenes${search}`);
}

afterEach(() => {
  vi.unstubAllEnvs();
  window.sessionStorage.clear();
  setSearch('');
});

describe('which destinations a site has', () => {
  it('five on every site, with no Radio item (D72 (1))', () => {
    expect(TOP_LEVEL_DESTINATIONS).toEqual(['exam', 'listening', 'scenes', 'messages', 'me']);
    // The radio is offered only where the site is known to be the international one: Listening's Radio tab.
    expect(radioOffered(true)).toBe(false);
    expect(radioOffered(null)).toBe(false);
    expect(radioOffered(false)).toBe(true);
  });

  it('Live Room goes back to Scenes on the China site and while not known; to the radio home elsewhere', () => {
    expect(liveHomeHref('zh', true)).toBe('/zh/scenes');
    expect(liveHomeHref('zh', null)).toBe('/zh/scenes');
    expect(liveHomeHref('zh', false)).toBe('/zh/radio');
  });
});

describe('the China site in the browser', () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function Probe() {
    const cn = useChinaSite();
    return <span data-cn={String(cn)} />;
  }
  const probe = () => container.querySelector('[data-cn]')?.getAttribute('data-cn');
  const tabs = () => Array.from(container.querySelectorAll('nav[data-testid="bottom-tab-bar"] a')).map((a) => a.textContent);

  it('a preview host is the international site, and the China site with ?site=cn, kept for the tab', () => {
    act(() => root.render(<Probe />));
    expect(probe()).toBe('false');
    setSearch('?site=cn');
    act(() => root.render(<Probe key="2" />));
    expect(probe()).toBe('true');
    // Navigating drops the parameter; the tab remembers it.
    setSearch('');
    act(() => root.render(<Probe key="3" />));
    expect(probe()).toBe('true');
    expect(window.sessionStorage.getItem(PREVIEW_SITE_KEY)).toBe('cn');
    setSearch('?site=intl');
    act(() => root.render(<Probe key="4" />));
    expect(probe()).toBe('false');
  });

  it('the tab bar: Exam · Listening · Scenes · Messages · Me, no Radio (D72)', () => {
    vi.stubEnv('NEXT_PUBLIC_SPACES_ENABLED', 'true');
    setSearch('?site=cn');
    act(() => root.render(<BottomTabBar locale="zh" />));
    expect(tabs()).toEqual(['nav.exam', 'nav.listening', 'nav.scenes', 'nav.messages', 'nav.me']);
  });

  it('the coming-soon screen, if an old link still reaches it: the five tabs, and none of them current (D72 (4))', () => {
    vi.stubEnv('NEXT_PUBLIC_SPACES_ENABLED', 'true');
    setSearch('?site=cn');
    pathnameRef.value = '/zh/coming-soon';
    try {
      act(() => root.render(<BottomTabBar locale="zh" />));
      expect(tabs()).toEqual(['nav.exam', 'nav.listening', 'nav.scenes', 'nav.messages', 'nav.me']);
      expect(container.querySelectorAll('[aria-current]')).toHaveLength(0);
      expect(container.querySelector('[data-testid="tab-bar-pill"]')).toBeNull();
    } finally {
      pathnameRef.value = '/zh/scenes';
    }
  });

  it('the international site has the same five: the radio moved into Listening (D72 (1), (3))', () => {
    vi.stubEnv('NEXT_PUBLIC_SPACES_ENABLED', 'true');
    act(() => root.render(<BottomTabBar locale="zh" />));
    expect(tabs()).toEqual(['nav.exam', 'nav.listening', 'nav.scenes', 'nav.messages', 'nav.me']);
  });
});

describe('radio addresses on the China site', () => {
  it.each([
    '/zh/radio',
    '/zh/radio/story/s1',
    '/zh/radio/settings',
    '/zh/radio/replay/s1',
    '/zh/radio/program/p1',
    '/zh/radio/serial/l1/p1',
    '/zh/radio/case/c1',
  ])('%s opens Listening, before the login gate (D72 (4))', async (path) => {
    vi.stubEnv('NEXT_PUBLIC_SPACES_ENABLED', 'true');
    expect(await redirectOf(`https://www.kazispace.cn${path}`)).toEqual({ status: 307, location: '/zh/listening' });
  });

  it("Live Room's two screens stay (signed out: the login gate, not Exam)", async () => {
    for (const path of ['/zh/radio/live', '/zh/radio/live/choose']) {
      const { location } = await redirectOf(`https://www.kazispace.cn${path}`);
      expect(location, path).toBe('/zh/login');
    }
  });

  it('the international site keeps every radio address (signed out: the login gate)', async () => {
    const { location } = await redirectOf('https://www.kazispace.ai/zh/radio/story/s1');
    expect(location).toBe('/zh/login');
  });

  it('a preview host follows ?site=cn', async () => {
    vi.stubEnv('NEXT_PUBLIC_SPACES_ENABLED', 'false');
    expect((await redirectOf('http://localhost:3000/zh/radio?site=cn')).location).toBe('/zh/listening');
    const { default: middleware } = await import('@/middleware');
    const res = middleware(new NextRequest('http://localhost:3000/zh/radio/story/s1?site=cn&x=1', { headers: { host: 'localhost:3000' } }));
    // The preview keeps ?site=cn, so the screen it lands on is drawn as the China site; nothing else is carried.
    expect(new URL(res.headers.get('location') ?? '').search).toBe('?site=cn');
    expect((await redirectOf('http://localhost:3000/zh/radio')).location).toBe('/zh/login');
  });
});

describe("Me's clearing row copy", () => {
  it('exists in every locale, and the Chinese says nothing about 电台', async () => {
    for (const locale of ['en', 'ru', 'kk', 'uz', 'zh']) {
      const messages = (await import(`@/lib/i18n/${locale}.json`)).default as {
        mine: { clearListening: Record<string, string> };
      };
      for (const key of ['row', 'confirm', 'cleared', 'failed']) {
        const value = messages.mine.clearListening[key];
        expect(value, `${locale} mine.clearListening.${key}`).toBeTruthy();
        expect(value).not.toContain('电台');
      }
    }
  });
});
