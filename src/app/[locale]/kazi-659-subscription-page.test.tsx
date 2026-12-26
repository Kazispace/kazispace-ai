/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useUIStore } from '@/lib/store';
import type { PlansResponse } from '@/lib/billing/checkout';

const searchRef = vi.hoisted(() => ({ value: '' }));
const push = vi.hoisted(() => vi.fn());
const plansState = vi.hoisted(() => ({
  value: { data: null as unknown, loading: false, failed: false, reload: vi.fn() },
}));
const summaryState = vi.hoisted(() => ({ value: { data: null as unknown, failed: false, reload: vi.fn() } }));
const createOrder = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => '/en/subscription',
  useSearchParams: () => new URLSearchParams(searchRef.value),
}));

vi.mock('next-intl', () => ({
  useTranslations: () => {
    const t = (key: string) => key;
    t.has = () => true;
    return t;
  },
}));

vi.mock('@/hooks/use-plans', () => ({
  usePlans: () => plansState.value,
  useAccountSummary: () => summaryState.value,
}));
vi.mock('@/lib/api-client', () => ({ createOrder: (...a: unknown[]) => createOrder(...a) }));

import SubscriptionPage from '@/app/[locale]/(workspace)/subscription/page';

const DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';

const PLANS: PlansResponse = {
  currency: 'CNY',
  plans: [
    { plan_id: 'pro_beta', family: 'pro', kind: 'subscription', currency: 'CNY', list_price: '29.90', pay_pct: 10, price: '2.99', credits: 3000, period: 'month' },
    { plan_id: 'pack_a', family: 'pack', kind: 'pack', currency: 'CNY', list_price: '9.90', pay_pct: 100, price: '9.90', credits: 500, period: null },
  ],
  providers: [
    { provider_id: 'wechat_pay', currency: 'CNY', kind: 'native_qr' },
    { provider_id: 'wechat_pay_jsapi', currency: 'CNY', kind: 'jsapi' },
  ],
};

function setUserAgent(ua: string) {
  Object.defineProperty(window.navigator, 'userAgent', { value: ua, configurable: true });
}

describe('KAZI-1650 plan page (/subscription)', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    searchRef.value = '';
    push.mockReset();
    createOrder.mockReset();
    plansState.value = { data: PLANS, loading: false, failed: false, reload: vi.fn() };
    summaryState.value = { data: { credits: { balance: 120 }, subscription: null, next_period_order: null }, failed: false, reload: vi.fn() };
    setUserAgent(DESKTOP);
    useUIStore.setState({ isTelegramMiniApp: false });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    host?.remove();
    root = null;
    host = null;
  });

  async function render() {
    await act(async () => {
      root!.render(<SubscriptionPage params={{ locale: 'en' }} />);
    });
  }
  const buyButtons = () => Array.from(host!.querySelectorAll('[data-testid^="plan-card-"] button'));

  it('shows each plan in the server order with the server price, the struck list price and what it grants', async () => {
    await render();
    const cards = Array.from(host!.querySelectorAll('[data-testid^="plan-card-"]'));
    expect(cards.map((c) => c.getAttribute('data-testid'))).toEqual(['plan-card-pro_beta', 'plan-card-pack_a']);
    const pro = cards[0].textContent ?? '';
    expect(pro).toContain('family.pro');
    expect(pro).toContain('2.99');
    expect(cards[0].querySelector('s')?.textContent).toContain('29.90');
    expect(pro).toContain('perMonth');
    expect(cards[1].querySelector('s')).toBeNull();
    expect(cards[1].textContent).toContain('once');
    expect(cards[1].textContent).toContain('neverExpires');
    expect(host!.textContent).toContain('finePrint');
  });

  it('says nothing about renewal when only credit packs are sold', async () => {
    plansState.value = { data: { ...PLANS, plans: [PLANS.plans[1]] }, loading: false, failed: false, reload: vi.fn() };
    await render();
    expect(host!.querySelectorAll('[data-testid^="plan-card-"]')).toHaveLength(1);
    expect(host!.textContent).not.toContain('finePrint');
  });

  it('puts the credit pack first when it was opened from a not-enough-credits entry', async () => {
    searchRef.value = '?first=pack';
    await render();
    const ids = Array.from(host!.querySelectorAll('[data-testid^="plan-card-"]')).map((c) => c.getAttribute('data-testid'));
    expect(ids).toEqual(['plan-card-pack_a', 'plan-card-pro_beta']);
  });

  it('offers the QR method on a desktop browser and, with one method, goes straight to the order on Buy', async () => {
    createOrder.mockResolvedValue({ success: true, data: { order_id: 'ord_7' } });
    await render();
    expect(host!.textContent).not.toContain('chooseMethod');
    expect(host!.textContent).toContain('payWith');
    await act(async () => {
      (buyButtons()[0] as HTMLButtonElement).click();
    });
    expect(createOrder).toHaveBeenCalledWith('pro_beta', 'wechat_pay');
    expect(push).toHaveBeenCalledWith('/en/orders/ord_7');
  });

  it('a double tap makes one order', async () => {
    let finish!: (v: unknown) => void;
    createOrder.mockReturnValue(new Promise((r) => { finish = r; }));
    await render();
    const [first, second] = buyButtons() as HTMLButtonElement[];
    await act(async () => {
      first.click();
      first.click();
      second.click();
    });
    expect(createOrder).toHaveBeenCalledTimes(1);
    expect(buyButtons().every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    await act(async () => finish({ success: true, data: { order_id: 'ord_1' } }));
  });

  it('on a phone browser it shows no Buy button and says where to pay instead', async () => {
    setUserAgent(IPHONE);
    await render();
    expect(buyButtons()).toHaveLength(0);
    const lines = Array.from(host!.querySelectorAll('[data-testid="no-method-line"]')).map((l) => l.textContent);
    expect(lines).toEqual(['useMiniProgram', 'useMiniProgram']);
    expect(host!.textContent).toContain('2.99'); // the plans and prices still show
  });

  it('KAZI-1776: on the US site a phone browser gets a Buy button for Stripe and orders it; the WeChat in-app browser does not', async () => {
    createOrder.mockResolvedValue({ success: true, data: { order_id: 'ord_9' } });
    plansState.value = {
      ...plansState.value,
      data: { ...PLANS, currency: 'USD', providers: [{ provider_id: 'stripe', currency: 'USD', kind: 'redirect' }] },
    };
    setUserAgent(IPHONE);
    await render();
    expect(host!.querySelectorAll('[data-testid="no-method-line"]')).toHaveLength(0);
    expect(buyButtons().length).toBeGreaterThan(0);
    await act(async () => {
      (buyButtons()[0] as HTMLButtonElement).click();
    });
    expect(createOrder).toHaveBeenCalledWith('pro_beta', 'stripe');

    // the WeChat in-app browser completes nothing
    await act(async () => {
      root!.unmount();
    });
    root = createRoot(host!);
    setUserAgent('Mozilla/5.0 (Linux; Android 13) MicroMessenger/8.0.40 Mobile');
    await render();
    expect(buyButtons()).toHaveLength(0);
  });

  it('shows no method the platform cannot complete: the Mini Program method is never offered on the web', async () => {
    plansState.value = { ...plansState.value, data: { ...PLANS, providers: [PLANS.providers[1]] } };
    await render();
    expect(buyButtons()).toHaveLength(0);
    expect(host!.querySelector('[data-testid="no-method-line"]')?.textContent).toBe('methodUnavailable');
  });

  it('asks which method when the server offers more than one that this device completes', async () => {
    plansState.value = {
      ...plansState.value,
      data: { ...PLANS, providers: [PLANS.providers[0], { provider_id: 'wechat_pay_2', currency: 'CNY', kind: 'native_qr' }] },
    };
    await render();
    await act(async () => {
      (buyButtons()[0] as HTMLButtonElement).click();
    });
    expect(createOrder).not.toHaveBeenCalled();
    expect(host!.textContent).toContain('chooseMethod');
  });

  it.each([
    ['PLAN_NOT_AVAILABLE', 422, 'unavailable'],
    ['PROVIDER_NOT_AVAILABLE', 422, 'methodUnavailable'],
    ['PAYMENT_CHANNEL_UNAVAILABLE', 502, 'channelDown'],
    ['NETWORK_ERROR', undefined, 'networkError'],
  ])('a refusal %s says so on its card and re-enables Buy', async (errorCode, status, copy) => {
    createOrder.mockResolvedValue({ success: false, errorCode, status });
    await render();
    await act(async () => {
      (buyButtons()[0] as HTMLButtonElement).click();
    });
    expect(host!.querySelector('[role="alert"]')?.textContent).toBe(copy);
    expect((buyButtons()[0] as HTMLButtonElement).disabled).toBe(false);
    expect(push).not.toHaveBeenCalled();
  });

  it('a subscription whose next period is already paid shows that text in place of its button; the page is not an error', async () => {
    createOrder.mockResolvedValue({ success: false, errorCode: 'NEXT_PERIOD_ALREADY_ORDERED', status: 409 });
    await render();
    await act(async () => {
      (buyButtons()[0] as HTMLButtonElement).click();
    });
    const card = host!.querySelector('[data-testid="plan-card-pro_beta"]')!;
    expect(card.textContent).toContain('nextPeriodPaid');
    expect(card.querySelector('button')).toBeNull();
    expect(host!.querySelector('[role="alert"]')).toBeNull();
  });

  it('shows skeleton cards while loading, the empty text, and the load failure with a retry', async () => {
    plansState.value = { ...plansState.value, data: null, loading: true };
    await render();
    expect(host!.querySelector('[data-testid="plans-loading"]')).not.toBeNull();

    act(() => root!.unmount());
    root = createRoot(host!);
    plansState.value = { ...plansState.value, data: { ...PLANS, plans: [] }, loading: false };
    await render();
    expect(host!.textContent).toContain('empty');
    expect(host!.querySelector('[data-testid="plan-list"]')).toBeNull();

    act(() => root!.unmount());
    root = createRoot(host!);
    plansState.value = { ...plansState.value, data: null, failed: true };
    await render();
    expect(host!.textContent).toContain('loadFailed');
    expect(host!.textContent).toContain('tryAgain');
  });

  it('prints the plan end date from the summary, or periodEnded when it is past, or noPlan', async () => {
    const future = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 19);
    summaryState.value = {
      ...summaryState.value,
      data: { credits: { balance: 5 }, subscription: { plan_id: 'pro_beta', family: 'pro', status: 'active', period_start: '2026-01-01T00:00:00', period_end: future, period_over: false }, next_period_order: null },
    };
    await render();
    expect(host!.querySelector('[data-testid="plans-account"]')?.textContent).toContain('validUntil');

    act(() => root!.unmount());
    root = createRoot(host!);
    summaryState.value = {
      ...summaryState.value,
      data: { credits: { balance: 5 }, subscription: { plan_id: 'pro_beta', family: 'pro', status: 'grace', period_start: '2026-01-01T00:00:00', period_end: '2026-01-31T00:00:00', period_over: true }, next_period_order: null },
    };
    await render();
    expect(host!.querySelector('[data-testid="plans-account"]')?.textContent).toContain('periodEnded');
    expect(host!.querySelector('[data-testid="plans-account"]')?.textContent).not.toContain('validUntil');
  });

  // Page header spec 0.2, "Back target": back returns to the screen that opened this
  // one, and the label names it. Upgrade prompts in Chat add `?return=chat`.
  it.each([
    ['', '/en/mine', 'me'],
    ['?return=chat', '/en/chat', 'chat'],
    // D37: the Radio destination's plan line.
    ['?return=radio', '/en/radio', 'radio'],
    ['?return=other', '/en/mine', 'me'],
  ])('back link for %j goes to %s labelled %s', async (search, href, label) => {
    searchRef.value = search;
    await render();
    const back = host?.querySelector('a[aria-label="backTo"]');
    expect(back?.getAttribute('href')).toBe(href);
    expect(back?.textContent).toBe(label);
  });
});
