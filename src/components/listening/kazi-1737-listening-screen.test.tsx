/**
 * @vitest-environment jsdom
 *
 * KAZI-1737, slice 1 — the Listening destination (kazispace-ui D72, D73; easy-listening.md 0.4 "Who sees it",
 * "Ways in", "Listening's screen"): one dark header with the title and the row of tabs (For you · All · Radio ·
 * History on the international site, For you · All · History on the China site), the tab the user was on last,
 * Radio while Easy Listening is switched off on the international site, the practice tabs' states by `GET home`,
 * the level switch and the 14-to-17 line.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  home: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
  china: { value: false as boolean | null },
}));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, vars?: Record<string, unknown>) =>
    vars ? `${ns}.${key}:${JSON.stringify(vars)}` : `${ns}.${key}`,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: m.replace, push: m.push }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => ({ ready: true, authenticated: true }) }));
vi.mock('@/lib/china-site', async (orig) => ({
  ...(await orig<typeof import('@/lib/china-site')>()),
  useChinaSite: () => m.china.value,
}));
vi.mock('@/lib/fun-listening/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/fun-listening/api')>()),
  getFunListeningHome: m.home,
}));

import { ListeningScreen } from '@/components/listening/listening-screen';
import { AUTH_SESSION_CLEARED_EVENT } from '@/lib/auth-session-events';
import { forgetListeningHome } from '@/components/listening/use-listening-home';
import { funListeningAccessOf, itemPath } from '@/lib/fun-listening/api';
import {
  LISTENING_BAND_STORAGE_KEY,
  LISTENING_TAB_STORAGE_KEY,
  listeningTabHref,
  listeningTabsFor,
  practiceTabOfSegment,
} from '@/lib/fun-listening/routes';
import type { FunListeningHome } from '@/types/fun-listening';

const HOME: FunListeningHome = { default_band: 'B1', band_source: 'english_level', aigc_label: true, age_gate: null, age_gate_message: null };
const OK = { success: true, data: HOME };
const OFF = { success: false, status: 404, errorCode: 'REGION_ACCOUNT_NOT_FOUND' };

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  m.home.mockReset();
  m.replace.mockReset();
  m.push.mockReset();
  m.china.value = false;
  window.localStorage.clear();
  forgetListeningHome();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`);
const tabs = () => Array.from(container.querySelectorAll('[role="tab"]'));

async function render(node: React.ReactNode) {
  await act(async () => root.render(node));
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe('addresses and tabs', () => {
  it('the international site has Radio third; the China site has no Radio (D72 (2))', () => {
    expect(listeningTabsFor(true)).toEqual(['recommended', 'all', 'radio', 'history']);
    expect(listeningTabsFor(false)).toEqual(['recommended', 'all', 'history']);
    expect(listeningTabHref('zh', 'recommended')).toBe('/zh/listening/for-you');
    expect(practiceTabOfSegment('history')).toBe('history');
    expect(practiceTabOfSegment('words')).toBeNull();
  });

  it('an item id keeps its slash, each part encoded (Data)', () => {
    expect(itemPath('2026-12-23/sd-01')).toBe('2026-12-23/sd-01');
    expect(itemPath('2026 12/a b')).toBe('2026%2012/a%20b');
  });

  it('tells the answers apart by error_code, never by the status alone (Data)', () => {
    expect(funListeningAccessOf({ success: true })).toBe('open');
    expect(funListeningAccessOf({ success: false, status: 404 })).toBe('off');
    // The real "off": `404 {"detail": "Not Found"}`, which apiRequest relabels.
    expect(funListeningAccessOf({ success: false, status: 404, errorCode: 'REGION_ACCOUNT_NOT_FOUND' })).toBe('off');
    expect(funListeningAccessOf({ success: false, status: 404, errorCode: 'fl_item_not_found' })).toBe('error');
    expect(funListeningAccessOf({ success: false, status: 403, errorCode: 'fl_not_in_audience' })).toBe('off');
    expect(funListeningAccessOf({ success: false, status: 403, errorCode: 'fl_paid_required' })).toBe('plan');
    expect(funListeningAccessOf({ success: false, status: 403, errorCode: 'fl_age_required' })).toBe('age');
    expect(funListeningAccessOf({ success: false, errorCode: 'NETWORK_ERROR' })).toBe('error');
  });
});

describe('the header and the row of tabs', () => {
  it('international: one header with the title, For you · All · Radio · History, the current tab selected', async () => {
    m.home.mockResolvedValue(OK);
    await render(<ListeningScreen locale="zh" tab="all" />);
    expect(q('listening-header')?.querySelector('h1')?.textContent).toBe('listening.title');
    expect(q('listening-header')?.className).toContain('bg-radio-bar');
    expect(tabs().map((t) => t.textContent)).toEqual([
      'listening.tab.recommended',
      'listening.tab.all',
      'listening.tab.radio',
      'listening.tab.history',
    ]);
    expect(tabs().map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false', 'false']);
    expect(container.querySelector('[role="tablist"]')?.getAttribute('aria-label')).toBe('listening.title');
  });

  it('China site: For you · All · History, and no copy naming the radio (D70, D72)', async () => {
    m.china.value = true;
    m.home.mockResolvedValue(OK);
    await render(<ListeningScreen locale="zh" tab="recommended" />);
    expect(tabs().map((t) => t.textContent)).toEqual(['listening.tab.recommended', 'listening.tab.all', 'listening.tab.history']);
    expect(container.textContent).not.toContain('radio');
  });

  it('choosing a tab navigates to its address; the Radio tab is the radio home', async () => {
    m.home.mockResolvedValue(OK);
    await render(<ListeningScreen locale="en" tab="recommended" />);
    await act(async () => (q('listening-tab-radio') as HTMLButtonElement).click());
    expect(m.push).toHaveBeenLastCalledWith('/en/radio');
    await act(async () => (q('listening-tab-history') as HTMLButtonElement).click());
    expect(m.push).toHaveBeenLastCalledWith('/en/listening/history');
  });

  it('arrow keys move between tabs', async () => {
    m.home.mockResolvedValue(OK);
    await render(<ListeningScreen locale="en" tab="all" />);
    const all = q('listening-tab-all') as HTMLButtonElement;
    await act(async () => all.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
    expect(m.push).toHaveBeenLastCalledWith('/en/radio');
  });

  it('a tab opened by its address is remembered, Radio included on the international site', async () => {
    m.home.mockResolvedValue(OK);
    await render(<ListeningScreen locale="en" tab="history" />);
    expect(window.localStorage.getItem(LISTENING_TAB_STORAGE_KEY)).toBe('history');
    await render(<ListeningScreen locale="en" tab="radio">{() => <p data-testid="radio-child" />}</ListeningScreen>);
    expect(window.localStorage.getItem(LISTENING_TAB_STORAGE_KEY)).toBe('radio');
    expect(q('radio-child')).not.toBeNull();
    expect(q('listening-level-switch')).toBeNull();
  });
});

describe('which tab opens from the tab bar (Row of tabs)', () => {
  it('the first time: For you', async () => {
    m.home.mockResolvedValue(OK);
    await render(<ListeningScreen locale="en" tab={null} />);
    expect(m.replace).toHaveBeenCalledWith('/en/listening/for-you');
  });

  it('the tab used last', async () => {
    window.localStorage.setItem(LISTENING_TAB_STORAGE_KEY, 'history');
    m.home.mockResolvedValue(OK);
    await render(<ListeningScreen locale="en" tab={null} />);
    expect(m.replace).toHaveBeenCalledWith('/en/listening/history');
  });

  it('Radio last: opens it at once, without waiting for GET home', async () => {
    window.localStorage.setItem(LISTENING_TAB_STORAGE_KEY, 'radio');
    m.home.mockReturnValue(new Promise(() => {}));
    await render(<ListeningScreen locale="en" tab={null} />);
    expect(m.replace).toHaveBeenCalledWith('/en/radio');
  });

  it('international, switched off (404): Radio, and the remembered tab is not changed', async () => {
    window.localStorage.setItem(LISTENING_TAB_STORAGE_KEY, 'all');
    m.home.mockResolvedValue(OFF);
    await render(<ListeningScreen locale="en" tab={null} />);
    expect(m.replace).toHaveBeenCalledWith('/en/radio');
    expect(window.localStorage.getItem(LISTENING_TAB_STORAGE_KEY)).toBe('all');
  });

  it('switched off, then the radio page, then launch: For you, not Radio (#394 review)', async () => {
    // Off, nothing remembered: Listening opens Radio.
    m.home.mockResolvedValue(OFF);
    await render(<ListeningScreen locale="en" tab={null} />);
    expect(m.replace).toHaveBeenCalledWith('/en/radio');
    // The radio page renders Listening on its Radio tab; while off, Radio is not remembered.
    await render(<ListeningScreen key="radio" locale="en" tab="radio">{() => <p />}</ListeningScreen>);
    expect(window.localStorage.getItem(LISTENING_TAB_STORAGE_KEY)).toBeNull();
    // Launch: Listening opens For you.
    forgetListeningHome();
    m.replace.mockReset();
    m.home.mockResolvedValue(OK);
    await render(<ListeningScreen key="on" locale="en" tab={null} />);
    expect(m.replace).toHaveBeenCalledWith('/en/listening/for-you');
  });

  it('signing out forgets GET home: the next account asks again', async () => {
    m.home.mockResolvedValue(OK);
    await render(<ListeningScreen locale="en" tab="all" />);
    expect(m.home).toHaveBeenCalledTimes(1);
    act(() => {
      window.dispatchEvent(new CustomEvent(AUTH_SESSION_CLEARED_EVENT));
    });
    m.home.mockResolvedValue({ success: false, status: 403, errorCode: 'fl_paid_required' });
    await render(<ListeningScreen key="next" locale="en" tab="all" />);
    expect(m.home).toHaveBeenCalledTimes(2);
    expect(q('listening-plan-required')).not.toBeNull();
  });

  it('while GET home is on its way: no tab selected and loading blocks, never For you first', async () => {
    m.home.mockReturnValue(new Promise(() => {}));
    await render(<ListeningScreen locale="en" tab={null} />);
    expect(tabs().every((t) => t.getAttribute('aria-selected') === 'false')).toBe(true);
    expect(q('listening-loading')).not.toBeNull();
    expect(m.replace).not.toHaveBeenCalled();
  });

  it('only 404 opens Radio: a failure counts as 200, and so do the 403s', async () => {
    m.home.mockResolvedValue({ success: false, errorCode: 'NETWORK_ERROR' });
    await render(<ListeningScreen locale="en" tab={null} />);
    expect(m.replace).toHaveBeenCalledWith('/en/listening/for-you');
    forgetListeningHome();
    m.replace.mockReset();
    m.home.mockResolvedValue({ success: false, status: 403, errorCode: 'fl_paid_required' });
    await render(<ListeningScreen key="2" locale="en" tab={null} />);
    expect(m.replace).toHaveBeenCalledWith('/en/listening/for-you');
  });

  it('China site: no exception, and a remembered Radio counts as none', async () => {
    m.china.value = true;
    window.localStorage.setItem(LISTENING_TAB_STORAGE_KEY, 'radio');
    m.home.mockResolvedValue(OFF);
    await render(<ListeningScreen locale="zh" tab={null} />);
    expect(m.replace).toHaveBeenCalledWith('/zh/listening/for-you');
    expect(m.replace).not.toHaveBeenCalledWith('/zh/radio');
  });

  it('waits until the site is known', async () => {
    m.china.value = null;
    m.home.mockResolvedValue(OK);
    await render(<ListeningScreen locale="zh" tab={null} />);
    expect(m.replace).not.toHaveBeenCalled();
  });
});

describe('what a practice tab shows (Who sees it)', () => {
  const content = () => <p data-testid="practice-child" />;

  it('open: the tab content, and the level switch with default_band', async () => {
    m.home.mockResolvedValue(OK);
    await render(<ListeningScreen locale="en" tab="recommended">{content}</ListeningScreen>);
    expect(q('practice-child')).not.toBeNull();
    expect(q('listening-level-switch')?.textContent).toBe('B1');
  });

  it('switched off or not in the audience: studio.comingSoon, nothing to tap; the header and tabs stay', async () => {
    for (const res of [OFF, { success: false, status: 403, errorCode: 'fl_not_in_audience' }]) {
      forgetListeningHome();
      m.home.mockResolvedValue(res);
      await render(<ListeningScreen key={String(res.status)} locale="en" tab="all">{content}</ListeningScreen>);
      expect(q('listening-coming-soon')?.textContent).toBe('studio.comingSoon');
      expect(q('listening-coming-soon')?.querySelector('a, button')).toBeNull();
      expect(q('practice-child')).toBeNull();
      expect(tabs()).toHaveLength(4);
      expect(q('listening-level-switch')).toBeNull();
    }
  });

  it('not Chinese or English: studio.comingSoon, and the server is not asked', async () => {
    await render(<ListeningScreen locale="ru" tab="recommended">{content}</ListeningScreen>);
    expect(q('listening-coming-soon')).not.toBeNull();
    expect(m.home).not.toHaveBeenCalled();
  });

  it('no paid plan: the plan line and one button to the plan page, back returns to Listening (D37)', async () => {
    m.home.mockResolvedValue({ success: false, status: 403, errorCode: 'fl_paid_required' });
    await render(<ListeningScreen locale="en" tab="recommended">{content}</ListeningScreen>);
    expect(q('listening-plan-required')?.textContent).toContain('listening.planRequired.body');
    expect(q('listening-plan-required-action')?.getAttribute('href')).toBe('/en/subscription?return=listening');
    expect(q('listening-plan-required-action')?.className).toContain('from-radio-accent-start');
    expect(q('practice-child')).toBeNull();
  });

  it("under 14 or no birth date: the answer's message, nothing else to tap", async () => {
    m.home.mockResolvedValue({ success: false, status: 403, errorCode: 'fl_age_required', error: '请先填写出生年月' });
    await render(<ListeningScreen locale="zh" tab="history">{content}</ListeningScreen>);
    expect(q('listening-age-required')?.textContent).toBe('请先填写出生年月');
    expect(q('listening-age-required')?.querySelector('a, button')).toBeNull();
  });

  it('the request fails: one-region error with states.retry, which asks again', async () => {
    m.home.mockResolvedValueOnce({ success: false, errorCode: 'NETWORK_ERROR' }).mockResolvedValueOnce(OK);
    await render(<ListeningScreen locale="en" tab="all">{content}</ListeningScreen>);
    const retry = q('listening-error')?.querySelector('button') as HTMLButtonElement;
    expect(retry.textContent).toBe('states.retry');
    await act(async () => retry.click());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(m.home).toHaveBeenCalledTimes(2);
    expect(q('practice-child')).not.toBeNull();
  });

  it('14 to 17 in rest hours: the tabs still list practice, with age_gate_message in one line', async () => {
    m.home.mockResolvedValue({ success: true, data: { ...HOME, age_gate: 'night', age_gate_message: '现在是休息时间' } });
    await render(<ListeningScreen locale="zh" tab="recommended">{content}</ListeningScreen>);
    expect(q('listening-age-gate')?.textContent).toBe('现在是休息时间');
    expect(q('practice-child')).not.toBeNull();
  });

  it('GET home is asked once while Listening is open, and kept while it is 200', async () => {
    m.home.mockResolvedValue(OK);
    await render(<ListeningScreen locale="en" tab="recommended">{content}</ListeningScreen>);
    await render(<ListeningScreen key="2" locale="en" tab="all">{content}</ListeningScreen>);
    expect(m.home).toHaveBeenCalledTimes(1);
  });
});

describe('the level switch (Header)', () => {
  it('opens a single-choice list of the four; picking one is kept on the device', async () => {
    m.home.mockResolvedValue(OK);
    await render(<ListeningScreen locale="en" tab="recommended">{() => null}</ListeningScreen>);
    await act(async () => (q('listening-level-switch') as HTMLButtonElement).click());
    const options = Array.from(container.querySelectorAll('[role="option"]'));
    expect(options.map((o) => o.textContent)).toEqual(['A2', 'B1', 'B2', 'C1']);
    expect(options.map((o) => o.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false', 'false']);
    await act(async () => (q('listening-level-C1') as HTMLElement).click());
    expect(window.localStorage.getItem(LISTENING_BAND_STORAGE_KEY)).toBe('C1');
    expect(q('listening-level-switch')?.textContent).toBe('C1');
    expect(q('listening-level-list')).toBeNull();
  });

  it('the level picked earlier wins over default_band', async () => {
    window.localStorage.setItem(LISTENING_BAND_STORAGE_KEY, 'A2');
    m.home.mockResolvedValue(OK);
    await render(<ListeningScreen locale="en" tab="all">{() => null}</ListeningScreen>);
    expect(q('listening-level-switch')?.textContent).toBe('A2');
  });
});

describe('the look (D73)', () => {
  it("every Listening tab is in Radio's dark look", async () => {
    m.home.mockResolvedValue(OK);
    await render(<ListeningScreen locale="en" tab="history" />);
    expect(q('listening-screen')?.className).toContain('from-radio-bg-top');
    expect(q('listening-tab-row')?.querySelector('[role="tablist"]')?.className).toContain('bg-radio-surface');
  });
});
