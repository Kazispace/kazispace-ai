/**
 * @vitest-environment jsdom
 */
/**
 * KAZI-1245 (kazispace-ui Homepage 0.2, D30): a public homepage at the locale root for
 * everyone, on every host, and no guest chat. It is live before the company facts are in
 * (Owen, 2026-11-03); on production hosts a missing fact is left out, and only preview
 * hosts show placeholders.
 */
import { existsSync } from 'node:fs';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => `home.${key}`,
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string, values?: Record<string, unknown>) =>
    values ? `home.${key}(${Object.values(values).join('|')})` : `home.${key}`,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/en',
}));

import middleware, { PAGE_CACHE_CONTROL } from '@/middleware';
import { Homepage } from '@/components/home/homepage';
import { HomeCtas } from '@/components/home/home-ctas';
import {
  CHINA_HERO_PHOTO,
  HOME_COVERS,
  SITE_FACTS,
  factFor,
  pickHomeCover,
  siteForRequest,
  type HomepageSite,
  type SiteFacts,
} from '@/lib/homepage-site';
import { useAuthStore } from '@/lib/store';

const PREVIEW = 'owen--kazispace.netlify.app';

function request(url: string, host: string, cookie?: string) {
  const headers: Record<string, string> = { host };
  if (cookie) headers.cookie = cookie;
  return new NextRequest(url, { headers });
}

function location(res: Response): string | null {
  const loc = res.headers.get('location');
  return loc ? new URL(loc).pathname + new URL(loc).search : null;
}

const FULL: Record<HomepageSite, SiteFacts> = {
  intl: { ...SITE_FACTS.intl, companyName: 'Co', address: 'A', email: 'e@x', termsUrl: '/t', privacyUrl: '/p', miniProgramQr: '/qr.png' },
  cn: {
    ...SITE_FACTS.cn,
    companyName: '公司',
    address: '地址',
    email: 'e@x',
    termsUrl: '/t',
    privacyUrl: '/p',
    icpNumber: 'ICP1',
    psbNumber: 'PSB1',
    psbUrl: 'https://psb',
    psbIcon: null,
    aiFilingNumber: 'AI1',
    miniProgramQr: '/qr.png',
  },
};

describe('KAZI-1245 which site, and is the homepage live', () => {
  it('production hosts map to their site; anything else is a preview', () => {
    expect(siteForRequest('kazispace.ai')).toEqual({ site: 'intl', production: true });
    expect(siteForRequest('www.kazispace.cn:443')).toEqual({ site: 'cn', production: true });
    expect(siteForRequest(PREVIEW)).toEqual({ site: 'intl', production: false });
    expect(siteForRequest(PREVIEW, 'cn')).toEqual({ site: 'cn', production: false });
    // ?site= is ignored on production hosts.
    expect(siteForRequest('kazispace.ai', 'cn').site).toBe('intl');
    expect(siteForRequest('deploy-preview-268--kazispace.netlify.app')).toEqual({ site: 'intl', production: false });
    expect(siteForRequest('localhost:3000', 'cn')).toEqual({ site: 'cn', production: false });
  });

  // Review of #268: placeholders fail closed. A host not positively a preview is production.
  it.each([
    ['origin-sae.internal.example', 'intl'],
    ['kazispace.netlify.app', 'intl'],
    ['cdn.kazispace.cn', 'cn'],
    ['slb.example.cn', 'cn'],
    ['', 'intl'],
  ])('unknown host %s is production (%s)', (host, site) => {
    expect(siteForRequest(host, 'cn')).toEqual({ site, production: true });
  });

  it('a missing fact: placeholder on a preview, nothing in production; a filled fact everywhere', () => {
    expect(factFor('cn', 'aiFilingNumber', false)).toBe('[生成式AI服务备案号]');
    expect(factFor('cn', 'aiFilingNumber', true)).toBeNull();
    expect(factFor('intl', 'address', true)).toBeNull();
    // The company names are in (Owen, 2026-12-25).
    expect(factFor('intl', 'companyName', true)).toBe('Kazispace Inc.');
    expect(factFor('cn', 'companyName', true)).toBe('成都卡兹科技有限公司');
    expect(factFor('cn', 'icpNumber', true, FULL)).toBe('ICP1');
    expect(factFor('cn', 'icpNumber', true)).toBe('蜀ICP备2026061977号');
    expect(factFor('intl', 'companyName', false, FULL)).toBe('Co');
  });
});

describe('KAZI-1245 middleware', () => {
  it.each([PREVIEW, 'kazispace.ai', 'www.kazispace.cn', 'origin-sae.internal.example'])(
    'no guest chat on %s: /chat signed out → sign-in, back to /chat after',
    (host) => {
      expect(location(middleware(request(`https://${host}/en/chat`, host)))).toBe('/en/login?redirect=%2Fen%2Fchat');
    }
  );

  // Owen, 2026-11-03: the sign-in page "keep circling" on www.kazispace.cn. The CDN kept a
  // page from an older deploy, whose script files the new image no longer has.
  it.each(['/zh/login', '/en/login', '/zh', '/en'])('%s is never kept by a CDN', (path) => {
    const res = middleware(request(`https://www.kazispace.cn${path}`, 'www.kazispace.cn'));
    expect(location(res)).toBeNull();
    expect(res.headers.get('cache-control')).toBe(PAGE_CACHE_CONTROL);
    expect(PAGE_CACHE_CONTROL).toContain('no-store');
  });

  it('the homepage itself is public', () => {
    for (const host of [PREVIEW, 'kazispace.ai', 'www.kazispace.cn']) {
      expect(location(middleware(request(`https://${host}/en`, host)))).toBeNull();
    }
  });

  it('the kazispace.cn homepage opens in Chinese unless the visitor chose a language', () => {
    expect(location(middleware(request('https://www.kazispace.cn/', 'www.kazispace.cn')))).toBe('/zh');
    expect(location(middleware(request(`https://${PREVIEW}/?site=cn`, PREVIEW)))).toBe('/zh?site=cn');
    const chosen = middleware(
      request('https://www.kazispace.cn/', 'www.kazispace.cn', 'kazi_locale_manual=1; kazi_preferred_locale=ru')
    );
    expect(location(chosen)).toBe('/ru');
  });

  it('kazispace.cn `/` stays Chinese even when profile language is English', () => { // pragma: allowlist secret
    const res = middleware(
      request(
        'https://www.kazispace.cn/', // pragma: allowlist secret
        'www.kazispace.cn', // pragma: allowlist secret
        'kazi_profile_language=en; NEXT_LOCALE=en'
      )
    );
    expect(location(res)).toBe('/zh');
    expect(res.headers.get('cache-control')).toMatch(/no-store/i);
  });

  it('kazispace.cn `/` honors an explicit manual English pick', () => { // pragma: allowlist secret
    expect(
      location(
        middleware(
          request(
            'https://www.kazispace.cn/', // pragma: allowlist secret
            'www.kazispace.cn', // pragma: allowlist secret
            'kazi_locale_manual=1; kazi_preferred_locale=en'
          )
        )
      )
    ).toBe('/en');
  });

  it('kazispace.cn /zh stays when profile language is English (second hop)', () => { // pragma: allowlist secret
    const res = middleware(
      request(
        'https://www.kazispace.cn/zh', // pragma: allowlist secret
        'www.kazispace.cn', // pragma: allowlist secret
        'kazi_profile_language=en; NEXT_LOCALE=en'
      )
    );
    expect(location(res)).toBeNull();
  });

  it('kazispace.cn /en stays when profile language is Chinese', () => { // pragma: allowlist secret
    expect(
      location(
        middleware(
          request(
            'https://www.kazispace.cn/en', // pragma: allowlist secret
            'www.kazispace.cn', // pragma: allowlist secret
            'kazi_profile_language=zh'
          )
        )
      )
    ).toBeNull();
  });

  it('kazispace.cn /zh/login still follows profile language', () => { // pragma: allowlist secret
    // Signed-out /login is public, so this is a locale rewrite rather than the auth gate.
    expect(
      location(
        middleware(
          request(
            'https://www.kazispace.cn/zh/login', // pragma: allowlist secret
            'www.kazispace.cn', // pragma: allowlist secret
            'kazi_profile_language=en'
          )
        )
      )
    ).toBe('/en/login');
  });

  it('manual mismatch on the China homepage is no-store', () => {
    const res = middleware(
      request(
        'https://www.kazispace.cn/zh', // pragma: allowlist secret
        'www.kazispace.cn', // pragma: allowlist secret
        'kazi_locale_manual=1; kazi_preferred_locale=en'
      )
    );
    expect(location(res)).toBe('/en');
    expect(res.headers.get('cache-control')).toMatch(/no-store/i);
  });
});

describe('KAZI-1245 the page', () => {
  beforeEach(() => {
    useAuthStore.setState({ authReady: true, isLoggedIn: false, user: null, token: null });
  });

  async function html(site: HomepageSite, production = false) {
    return renderToStaticMarkup(await Homepage({ locale: 'en', site, production }));
  }

  it('signed out: Sign up and Log in to the sign-in screen, no Open KaziSpace', async () => {
    const out = await html('intl');
    expect(out).toContain('home.signUp');
    expect(out).toContain('home.logIn');
    // Sign-in from the homepage lands in Space.
    expect(out).toMatch(/href="\/en\/login\?redirect=%2Fen%2F(spaces|chat)"/);
    // Sign up opens the screen titled for signing up (Homepage 0.4); Log in does not.
    const links = Array.from(new DOMParser().parseFromString(out, 'text/html').querySelectorAll('a'))
      .filter((a) => a.textContent === 'home.signUp' || a.textContent === 'home.logIn')
      .map((a) => [a.textContent, a.getAttribute('href') ?? ''] as const);
    expect(links.filter(([label]) => label === 'home.signUp')).toHaveLength(3);
    expect(links.filter(([label]) => label === 'home.logIn')).toHaveLength(2);
    for (const [label, href] of links) {
      if (label === 'home.signUp') expect(href).toMatch(/&mode=signup$/);
      else expect(href).not.toContain('mode=');
    }
    expect(out).not.toContain('home.openApp');
  });

  it('signed in: Open KaziSpace to Space, and no Sign up / Log in (once the session is known)', () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    useAuthStore.setState({ authReady: true, isLoggedIn: true });
    const host = document.createElement('div');
    const root = createRoot(host);
    for (const placement of ['bar', 'hero', 'closing'] as const) {
      act(() => root.render(<HomeCtas locale="en" placement={placement} />));
      // The signed-out pair stays laid out, hidden and out of the tab order, so the slot keeps its width.
      const visible = Array.from(host.querySelectorAll('a')).filter((a) => !a.closest('[aria-hidden="true"]'));
      expect(visible.map((a) => a.textContent)).toEqual(['home.openApp']);
      expect(visible[0].getAttribute('href')).toMatch(/^\/en\/(spaces|chat)$/);
      const hidden = Array.from(host.querySelectorAll('[aria-hidden="true"] a'));
      expect(hidden.length).toBeGreaterThan(0);
      expect(hidden.every((a) => a.getAttribute('tabindex') === '-1')).toBe(true);
    }
    act(() => root.render(<HomeCtas locale="zh" placement="bar" site="cn" />));
    expect(host.querySelector('a:not([tabindex="-1"])')?.textContent).toBe('home.china.openApp');
    // The signup gift is for visitors without an account (Homepage 0.9.2).
    act(() => root.render(<HomeCtas locale="zh" placement="hero" site="cn" />));
    expect(host.querySelector('[data-testid="home-signup-gift"]')?.getAttribute('aria-hidden')).toBe('true');
    act(() => root.unmount());
  });

  it('server render (session not known yet) draws the signed-out pair', async () => {
    useAuthStore.setState({ authReady: true, isLoggedIn: true });
    expect(await html('intl')).toContain('home.signUp');
  });

  it('until the session is known, the signed-out pair is drawn', async () => {
    useAuthStore.setState({ authReady: false, isLoggedIn: true });
    expect(await html('intl')).toContain('home.signUp');
  });

  it('one h1; the three features, the technology and the four ways to practise (Homepage 0.5); no chat on the page', async () => {
    const out = await html('intl');
    expect(out.match(/<h1/g)).toHaveLength(1);
    expect(out.match(/home\.features\.[a-z]+\.title/g)).toEqual([
      'home.features.micro.title',
      'home.features.adaptive.title',
      'home.features.feedback.title',
    ]);
    expect(out.match(/home\.tech\.[a-z]+\.title/g)).toEqual([
      'home.tech.native.title',
      'home.tech.memory.title',
      'home.tech.react.title',
    ]);
    expect(out.match(/home\.modes\.[a-z]+\.title/g)).toEqual([
      'home.modes.exam.title',
      'home.modes.live.title',
      'home.modes.stories.title',
      'home.modes.scenes.title',
    ]);
    expect(out).not.toContain('home.steps.');
    expect(out).not.toMatch(/<textarea|composer/i);
  });

  it('kazispace.cn: leads with the learning agent, then six ways to practise, progress and the founder (Homepage 0.12; D89)', async () => {
    const out = await html('cn');
    expect(out.match(/home\.china\.agent\.[a-z]+\.title/g)).toEqual([
      'home.china.agent.memory.title',
      'home.china.agent.progress.title',
      'home.china.agent.adaptive.title',
    ]);
    expect(out.match(/home\.china\.tech\.[a-z]+\.title/g)).toEqual([
      'home.china.tech.review.title',
      'home.china.tech.ladder.title',
      'home.china.tech.control.title',
    ]);
    expect(out.match(/home\.china\.modes\.[a-z]+\.title/g)).toEqual([
      'home.china.modes.sprint.title',
      'home.china.modes.exam.title',
      'home.china.modes.buddy.title',
      'home.china.modes.scenes.title',
      'home.china.modes.listening.title',
      'home.china.modes.search.title',
    ]);
    // Sections in order, one h1, and the example passport is marked as an example.
    const order = ['china.agent.title', 'china.modes.title', 'china.progress.title', 'china.tech.title', 'china.founder.title'];
    const at = order.map((k) => out.indexOf(`<h2 class="text-2xl font-semibold">home.${k}`));
    expect(at.every((n) => n > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(out.match(/<h1/g)).toHaveLength(1);
    expect(out).toContain('home.china.progress.sample');
    // The hero and closing buttons say "start"; the bar still says "Sign up".
    expect(out.match(/home\.china\.start/g)).toHaveLength(2);
    expect(out.match(/home\.signUp/g)).toHaveLength(1);
    // The signup gift, once, under the hero's buttons (Homepage 0.9.2).
    expect(out.match(/home\.china\.signupGift/g)).toHaveLength(1);
    // None of it on the international site.
    expect(await html('intl')).not.toContain('home.china.');
  });

  it('the exam chips follow the site (Homepage 0.5, Per site)', async () => {
    const exams = (out: string) => Array.from(out.matchAll(/data-exam="([a-z]+)"/g), (m) => m[1]);
    expect(exams(await html('intl'))).toEqual(['cambridge', 'ielts']);
    expect(exams(await html('cn'))).toEqual(['cambridge', 'ielts', 'gaokao', 'cet', 'kaoyan']);
  });

  it('kazispace.ai: Telegram, no filing lines', async () => {
    const out = await html('intl');
    expect(out).toContain('home.platforms.telegram');
    expect(out).not.toContain('home.platforms.wechat');
    expect(out).not.toContain('data-testid="home-icp"');
  });

  it('kazispace.cn: WeChat, and the ICP line links to the filing site', async () => {
    const out = await html('cn');
    expect(out).toContain('home.platforms.wechat');
    expect(out).not.toContain('home.platforms.telegram');
    expect(out).toMatch(/href="https:\/\/beian\.miit\.gov\.cn\/"[^>]*data-testid="home-icp"/);
    expect(out).toContain('蜀ICP备2026061977号');
    expect(out).toContain('[生成式AI服务备案号]');
  });

  it('the top bar and the footer use the horizontal logo (D10), not the mark with typed text', async () => {
    const out = await html('intl');
    expect(out.match(/src="\/brand\/kazispace-logo-horizontal\.png"/g)).toHaveLength(2);
    expect(out).not.toContain('kazispace-mark.png');
    expect(out).toMatch(/<img src="\/brand\/kazispace-logo-horizontal\.png" alt="KaziSpace"/);
    // Served straight from /public, never through the Next.js image optimizer: the China
    // image (SAE) has none, and the logo did not show on www.kazispace.cn (Owen, 2026-11-03).
    expect(out).not.toContain('/_next/image');
    expect(out).toMatch(/<img src="\/home\/cover-consultant-(easy|fun|24h)\.jpg"/);
  });

  it('puts the brand name in the top bar and the site name in the footer, on the China site only', async () => {
    const cn = await html('cn');
    expect(cn).toMatch(/data-testid="home-brand"[^>]*>home\.china\.brand</);
    expect(cn).toMatch(/data-testid="home-site-name"[^>]*>home\.china\.siteName</);
    expect(await html('intl')).not.toMatch(/home-brand|home-site-name/);
  });

  it('kazispace.cn shows its public security filing number, linked to its record', async () => {
    const out = await html('cn', true);
    expect(out).toMatch(
      /href="https:\/\/beian\.mps\.gov\.cn\/#\/query\/webSearch\?code=51019002010756"[^>]*data-testid="home-psb"[^>]*>川公网安备51019002010756号</
    );
    expect(await html('intl', true)).not.toContain('川公网安备');
    // And its ICP filing number, linked to the MIIT filing site.
    expect(await html('cn', true)).toMatch(/href="https:\/\/beian\.miit\.gov\.cn\/"[^>]*data-testid="home-icp"[^>]*>蜀ICP备2026061977号</);
    expect(await html('intl', true)).not.toContain('ICP备');
  });

  it('production with facts still missing: no placeholder, no empty column, link or filing line', async () => {
    for (const site of ['intl', 'cn'] as const) {
      const out = await html(site, true);
      expect(out).not.toMatch(/\[[^\]]*(·|备案|公司|联系|QR)[^\]]*\]/);
      // The company name is in, and only this site's own; the address is not yet.
      const [name, other] = site === 'cn' ? ['成都卡兹科技有限公司', 'Kazispace Inc.'] : ['Kazispace Inc.', '成都卡兹科技有限公司'];
      expect(out).toContain(`<span>${name}</span>`);
      expect(out).not.toContain(other);
      expect(out).not.toContain('home.footer.contact');
      expect(out).not.toContain('home.footer.legal');
      // The ICP and public security numbers are in for .cn (tested above); the rest is not yet.
      if (site === 'intl') expect(out).not.toContain('data-testid="home-icp"');
      expect(out).not.toContain('data-testid="home-ai-filing"');
      // KAZI-1816: the WeChat code is in (Homepage 0.11.1), so only the international site's mini program still has
      // none. Every site's Web card has its own address and QR code (one "Scan to open"), the China site's mini card a
      // second one.
      const scans = out.split('home.platforms.scan').length - 1;
      expect(scans).toBe(site === 'cn' ? 2 : 1);
      if (site === 'cn') expect(out).toContain('src="/home/wechat-miniprogram-code.png"');
      expect(out).toContain(site === 'cn' ? 'src="/home/site-qr-cn.png"' : 'src="/home/site-qr-intl.png"');
      expect(out).toContain(site === 'cn' ? 'href="https://www.kazispace.cn"' : 'href="https://kazispace.ai"');
      expect(out).toContain(`home.footer.copyright(2026|${name})`.replace('2026', String(new Date().getFullYear())));
      // The page itself is all there.
      expect(out).toContain(site === 'cn' ? 'home.china.agent.memory.title' : 'home.features.feedback.title');
      expect(out).toContain('home.signUp');
    }
  });
});

// KAZI-1250 (kazispace-ui Homepage 0.3): the hero shows one of three covers at random.
describe('KAZI-1250 homepage cover', () => {
  it('picks each of the three covers, and never anything else', () => {
    expect(HOME_COVERS).toHaveLength(3);
    expect(pickHomeCover(() => 0)).toBe('/home/cover-consultant-easy.jpg');
    expect(pickHomeCover(() => 0.5)).toBe('/home/cover-consultant-fun.jpg');
    expect(pickHomeCover(() => 0.999)).toBe('/home/cover-consultant-24h.jpg');
    // Defensive bounds: a random() of exactly 1 still lands on the last cover.
    expect(pickHomeCover(() => 1)).toBe('/home/cover-consultant-24h.jpg');
  });

  it('the hero shows a cover, not the old chat screenshot', async () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const out = renderToStaticMarkup(await Homepage({ locale: 'en', site: 'intl', production: true }));
    spy.mockRestore();
    expect(out).toMatch(/<img src="\/home\/cover-consultant-fun\.jpg" alt="home\.hero\.imageAlt"[^>]*data-testid="home-cover"/);
    expect(out).not.toContain('chat-phone');
  });

  it('the China site shows no drawn cover but its own photo, which is in the app (Homepage 0.9)', async () => {
    const out = renderToStaticMarkup(await Homepage({ locale: 'zh', site: 'cn', production: true }));
    expect(out).not.toContain('cover-consultant');
    expect(out).toContain(`src="${CHINA_HERO_PHOTO}" alt="home.china.hero.imageAlt"`);
    expect(existsSync(`public${CHINA_HERO_PHOTO}`)).toBe(true);
  });

  it('the China homepage copy says nothing about radio, hosts or news (D71)', async () => {
    const zh = (await import('@/lib/i18n/zh.json')).default as { home: { china: unknown } };
    expect(JSON.stringify(zh.home.china)).not.toMatch(/电台|主播|新闻/);
  });
});
