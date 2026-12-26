/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';

const getLedgerPage = vi.hoisted(() => vi.fn());
const getAccountSummary = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api-client', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return {
    ...real,
    getLedgerPage: (...a: unknown[]) => getLedgerPage(...a),
    getAccountSummary: (...a: unknown[]) => getAccountSummary(...a),
  };
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/en/ledger',
  useSearchParams: () => new URLSearchParams(''),
}));
vi.mock('next-intl', () => ({
  useTranslations: () => {
    const t = (key: string, values?: Record<string, unknown>) =>
      values ? `${key}(${Object.entries(values).map(([k, v]) => `${k}=${v}`).join(',')})` : key;
    t.has = () => true;
    return t;
  },
}));

import LedgerPage from '@/app/[locale]/(workspace)/ledger/page';
import CreditsPage from '@/app/[locale]/(workspace)/credits/page';
import {
  FEATURES,
  dayHeading,
  entryLabelKey,
  featureLabelKey,
  formatSignedCredits,
  isoDateIn,
} from '@/lib/billing/ledger';

const day = (date: string, extra: Record<string, unknown> = {}) => ({
  date,
  entries: [
    { type: 'purchase', amount: 500, balance_after: 600, at: `${date}T13:00:00+08:00`, order_id: 'ord_9' },
    { type: 'signup_gift', amount: 100, balance_after: 100, at: `${date}T12:00:00+08:00` },
  ],
  usage: [
    { feature: 'chat_turn', amount: -0.2, count: 2 },
    { feature: 'audio_station', amount: -0.03, count: 0 },
  ],
  ...extra,
});

describe('KAZI-1768 credit history (/ledger)', () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });
  beforeEach(() => {
    getLedgerPage.mockReset();
    getAccountSummary.mockReset();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  async function render(el: React.ReactElement) {
    await act(async () => {
      root.render(el);
    });
  }
  const q = (id: string) => Array.from(host.querySelectorAll(`[data-testid="${id}"]`));

  it('asks with the device time zone and shows each day: entries one by one, then usage per feature', async () => {
    getLedgerPage.mockResolvedValue({ success: true, data: { days: [day('2026-01-10')], next_before: null, tz: 'UTC' } });
    await render(<LedgerPage params={{ locale: 'en' }} />);
    expect(getLedgerPage).toHaveBeenCalledWith({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone, before: undefined });
    expect(q('ledger-day')).toHaveLength(1);
    expect(q('ledger-entry-label').map((e) => e.textContent)).toEqual(['entry.purchase', 'entry.signup_gift']);
    expect(q('ledger-entry-amount').map((e) => e.textContent)).toEqual(['+500', '+100']);
    const usage = q('ledger-usage');
    expect(usage.map((e) => e.textContent)).toEqual([
      'feature.chat_turnhistory.usageCount(count=2)\u22120.2',
      'feature.audio_station\u22120.03',
    ]);
    expect(host.textContent).toContain('history.order(orderId=ord_9)');
  });

  it('shows times in the zone the server grouped the days in, and asks later pages in it (ai#403 review)', async () => {
    // After the retry without tz the server answers tz: "UTC"; any zone other than the device's shows the same rule.
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone === 'America/New_York' ? 'Asia/Tokyo' : 'America/New_York';
    const at = '2026-01-10T23:30:00+00:00';
    const one = { date: '2026-01-10', entries: [{ type: 'bonus', amount: 5, balance_after: 5, at }], usage: [] };
    getLedgerPage
      .mockResolvedValueOnce({ success: true, data: { days: [one], next_before: '2025-12-22', tz: zone } })
      .mockResolvedValueOnce({ success: true, data: { days: [], next_before: null, tz: zone } });
    await render(<LedgerPage params={{ locale: 'en' }} />);
    const want = new Intl.DateTimeFormat('en', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(new Date(at));
    expect(q('ledger-entry')[0].textContent).toContain(want);
    const more = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'history.loadMore')!;
    await act(async () => {
      more.click();
    });
    expect(getLedgerPage.mock.calls[1][0]).toEqual({ tz: zone, before: '2025-12-22' });
  });

  it('an entry with an order opens that order; one without is not a link', async () => {
    getLedgerPage.mockResolvedValue({ success: true, data: { days: [day('2026-01-10')], next_before: null, tz: 'UTC' } });
    await render(<LedgerPage params={{ locale: 'en' }} />);
    const [withOrder, without] = q('ledger-entry');
    expect(withOrder.tagName).toBe('A');
    expect(withOrder.getAttribute('href')).toBe('/en/orders/ord_9');
    expect(without.tagName).not.toBe('A');
  });

  it('pages by next_before and adds the older days below', async () => {
    getLedgerPage
      .mockResolvedValueOnce({ success: true, data: { days: [day('2026-01-10')], next_before: '2025-12-22', tz: 'UTC' } })
      .mockResolvedValueOnce({ success: true, data: { days: [day('2025-12-21')], next_before: null, tz: 'UTC' } });
    await render(<LedgerPage params={{ locale: 'en' }} />);
    const more = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'history.loadMore')!;
    await act(async () => {
      more.click();
    });
    expect(getLedgerPage.mock.calls[1][0]).toMatchObject({ before: '2025-12-22' });
    expect(q('ledger-day')).toHaveLength(2);
    expect(Array.from(host.querySelectorAll('button')).some((b) => b.textContent === 'history.loadMore')).toBe(false);
  });

  it('no activity at all is the empty state with the buy button', async () => {
    getLedgerPage.mockResolvedValue({ success: true, data: { days: [], next_before: null, tz: 'UTC' } });
    await render(<LedgerPage params={{ locale: 'en' }} />);
    expect(q('ledger-empty')).toHaveLength(1);
    expect(host.textContent).toContain('buy');
  });

  it('a failed first page offers to try again; a failed later page keeps the days shown', async () => {
    getLedgerPage.mockResolvedValueOnce({ success: false, error: 'x', status: 500 });
    await render(<LedgerPage params={{ locale: 'en' }} />);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('history.loadFailed');

    getLedgerPage
      .mockResolvedValueOnce({ success: true, data: { days: [day('2026-01-10')], next_before: '2025-12-22', tz: 'UTC' } })
      .mockResolvedValueOnce({ success: false, error: 'x', status: 500 });
    const again = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'tryAgain')!;
    await act(async () => {
      again.click();
    });
    const more = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'history.loadMore')!;
    await act(async () => {
      more.click();
    });
    expect(q('ledger-day')).toHaveLength(1);
    expect(q('ledger-more-failed')).toHaveLength(1);
  });
});

describe('KAZI-1768 Credits page (/credits)', () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    getAccountSummary.mockReset();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('shows the balance and only the parts that are not zero, with the subscription end date', async () => {
    getAccountSummary.mockResolvedValue({
      success: true,
      data: {
        credits: { balance: 3100.5, subscription: 3000, purchased: 0, bonus: 100.5 },
        subscription: { plan_id: 'pro', family: 'pro', status: 'active', period_start: '2026-12-01T00:00:00+00:00', period_end: '2027-01-01T00:00:00+00:00', period_over: false },
        next_period_order: null,
      },
    });
    await act(async () => {
      root.render(<CreditsPage params={{ locale: 'en' }} />);
    });
    expect(host.querySelector('[data-testid="credits-balance"]')?.textContent).toBe('3,100.5');
    expect(host.querySelector('[data-testid="credits-bucket-subscription"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="credits-bucket-purchased"]')).toBeNull();
    expect(host.querySelector('[data-testid="credits-bucket-bonus"]')?.textContent).toContain('100.5');
    expect(host.querySelector('[data-testid="credits-subscription-until"]')?.textContent).toMatch(/subscriptionUntil\(date=.*2027/);
    expect(host.querySelector('[data-testid="credits-history-link"]')?.getAttribute('href')).toBe('/en/ledger');
  });

  it('a failed summary offers to try again', async () => {
    getAccountSummary.mockResolvedValue({ success: false, error: 'x' });
    await act(async () => {
      root.render(<CreditsPage params={{ locale: 'en' }} />);
    });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('loadFailed');
  });
});

describe('KAZI-1768 ledger helpers and copy', () => {
  it('unknown entry types are adjustments and unknown features are other', () => {
    expect(entryLabelKey('purchase')).toBe('entry.purchase');
    expect(entryLabelKey('something_new')).toBe('entry.adjustment');
    expect(featureLabelKey('chat_turn')).toBe('feature.chat_turn');
    expect(featureLabelKey('chat')).toBe('feature.other');
  });

  it('calls the audio station Buddy Dialogue on the China site only', () => {
    expect(featureLabelKey('audio_station', true)).toBe('feature.buddy');
    expect(featureLabelKey('audio_station')).toBe('feature.audio_station');
    expect(featureLabelKey('chat_turn', true)).toBe('feature.chat_turn');
    expect(zh.credits.feature.buddy).toBe('好友对话');
  });

  it('formats amounts with at most two decimals and a sign', () => {
    expect(formatSignedCredits(500, 'en')).toBe('+500');
    expect(formatSignedCredits(-0.8, 'en')).toBe('\u22120.8');
    expect(formatSignedCredits(-0.03, 'en')).toBe('\u22120.03');
    expect(formatSignedCredits(0, 'en')).toBe('0');
  });

  it('heads today and yesterday by name and other days by date, the year only when it differs', () => {
    expect(dayHeading('2026-01-10', '2026-01-10', 'en')).toEqual({ kind: 'today' });
    expect(dayHeading('2025-12-31', '2026-01-01', 'en')).toEqual({ kind: 'yesterday' });
    const same = dayHeading('2026-01-05', '2026-01-10', 'en');
    const older = dayHeading('2025-12-05', '2026-01-10', 'en');
    expect(same.kind === 'date' && same.text).not.toMatch(/2026/);
    expect(older.kind === 'date' && older.text).toMatch(/2025/);
  });

  it('dates a moment in the given time zone', () => {
    const late = new Date('2026-01-10T17:30:00Z');
    expect(isoDateIn(late, 'UTC')).toBe('2026-01-10');
    expect(isoDateIn(late, 'Asia/Shanghai')).toBe('2026-01-11');
  });

  it('every feature, entry type and key the pages use has copy in English and Chinese', () => {
    for (const dict of [en, zh] as unknown as Record<string, Record<string, Record<string, unknown>>>[]) {
      for (const f of [...FEATURES, 'other']) expect(dict.credits.feature[f], f).toBeTruthy();
      for (const ty of ['subscription_credits', 'purchase', 'signup_gift', 'bonus', 'subscription_expired', 'refund_taken_back', 'adjustment']) {
        expect(dict.credits.entry[ty], ty).toBeTruthy();
      }
      for (const k of ['title', 'today', 'yesterday', 'balanceAfter', 'order', 'usageCount', 'loadMore', 'empty', 'loadFailed']) {
        expect(dict.credits.history[k], k).toBeTruthy();
      }
    }
  });
});

describe('KAZI-1768 getLedgerPage', () => {
  it('asks once more without tz when the server does not know the zone', async () => {
    vi.resetModules();
    vi.doUnmock('@/lib/api-client');
    const calls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      calls.push(String(url));
      if (String(url).includes('tz=')) {
        return new Response(JSON.stringify({ detail: { error_code: 'VALIDATION_ERROR', message: 'tz' } }), { status: 422, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ days: [], next_before: null, tz: 'UTC' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const { getLedgerPage: real } = await import('@/lib/api-client');
    const res = await real({ tz: 'Mars/Olympus', before: '2026-01-01' });
    vi.unstubAllGlobals();
    expect(res.success).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain('tz=Mars%2FOlympus');
    expect(calls[1]).not.toContain('tz=');
    expect(calls[1]).toContain('before=2026-01-01');
  });
});
