/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUIStore } from '@/lib/store';
import { REDIRECT_ORDER_KEY, type PlansResponse } from '@/lib/billing/checkout';

/**
 * KAZI-1756 — Alipay on Web desktop (kazispace-ui plans-and-checkout, "The redirect screen"): leave for the
 * provider's page only on the user's tap, remember the order for the tab, and on return read the order's own state.
 */

const push = vi.hoisted(() => vi.fn());
const createOrder = vi.hoisted(() => vi.fn());
const getOrder = vi.hoisted(() => vi.fn());
const go = vi.hoisted(() => vi.fn());
const orderHook = vi.hoisted(() => ({ value: {} as Record<string, unknown>, ids: [] as string[] }));
const refresh = vi.hoisted(() => vi.fn());
// Copy keys that exist in this test (the real locale files have method.alipay, not method.wechat_pay).
const known = vi.hoisted(() => new Set(['method.alipay', 'method.native_qr', 'method.redirect', 'redirecting', 'payNow']));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => '/en/subscription',
  useSearchParams: () => new URLSearchParams(''),
}));
vi.mock('next-intl', () => ({
  useTranslations: () => {
    const t = (key: string) => key;
    t.has = (key: string) => (key.startsWith('method.') ? known.has(key) : true);
    return t;
  },
}));
const PLANS: PlansResponse = {
  currency: 'CNY',
  plans: [{ plan_id: 'pack_a', family: 'pack', kind: 'pack', currency: 'CNY', list_price: '9.90', pay_pct: 100, price: '9.90', credits: 500, period: null }],
  providers: [
    { provider_id: 'wechat_pay', currency: 'CNY', kind: 'native_qr' },
    { provider_id: 'alipay', currency: 'CNY', kind: 'redirect' },
  ],
};
const plansState = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/hooks/use-plans', () => ({
  usePlans: () => ({ data: plansState.value, loading: false, failed: false, reload: vi.fn() }),
  useAccountSummary: () => ({ data: { credits: { balance: 1 }, subscription: null, next_period_order: null }, failed: false, reload: vi.fn() }),
}));
vi.mock('@/lib/api-client', () => ({
  createOrder: (...a: unknown[]) => createOrder(...a),
  getOrder: (...a: unknown[]) => getOrder(...a),
}));
vi.mock('@/lib/billing/navigate', () => ({ goToProviderPage: (u: string) => go(u) }));
vi.mock('@/hooks/use-order', () => ({
  useOrder: (id: string) => {
    orderHook.ids.push(id);
    return orderHook.value;
  },
}));

import SubscriptionPage from '@/app/[locale]/(workspace)/subscription/page';
import OrderPage from '@/app/[locale]/(workspace)/orders/[orderId]/page';
import CheckoutReturnPage from '@/app/[locale]/(workspace)/checkout/return/page';

const DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
const URL1 = 'https://openapi.alipay.com/gateway.do?sign=first';
const URL2 = 'https://openapi.alipay.com/gateway.do?sign=second';

function redirectOrder(state: string, extra: Record<string, unknown> = {}) {
  return {
    order_id: 'ord_ali', state, payment_status: state === 'done' ? 'paid' : 'pending', fulfillment_status: state === 'done' ? 'fulfilled' : 'pending',
    plan_id: 'pack_a', currency: 'CNY', amount: '9.90', expires_at: new Date(Date.now() + 25 * 60_000).toISOString(),
    payment_instructions: { provider_id: 'alipay', kind: 'redirect', redirect_url: URL1 }, ...extra,
  };
}
function setOrder(state: string | null, extra: Record<string, unknown> = {}) {
  orderHook.value = {
    order: state ? redirectOrder(state, extra) : null, state,
    loadFailed: false, notFound: false, offline: false, cancelling: false, cancel: vi.fn(), startedAt: Date.now(), refresh,
  };
}

describe('KAZI-1756 Alipay redirect (Web desktop)', () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });
  beforeEach(() => {
    push.mockReset();
    createOrder.mockReset();
    getOrder.mockReset();
    go.mockReset();
    refresh.mockReset();
    orderHook.ids = [];
    plansState.value = PLANS;
    window.sessionStorage.clear();
    Object.defineProperty(window.navigator, 'userAgent', { value: DESKTOP, configurable: true });
    useUIStore.setState({ isTelegramMiniApp: false });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const text = () => host.textContent ?? '';
  const click = async (el: Element | null | undefined) => {
    expect(el).toBeTruthy();
    await act(async () => {
      (el as HTMLElement).click();
    });
  };
  // The browser shows the page again from its back/forward cache (Back from the provider's page).
  const restoreFromCache = async (persisted = true) => {
    const e = new Event('pageshow');
    Object.defineProperty(e, 'persisted', { value: persisted });
    await act(async () => {
      window.dispatchEvent(e);
    });
  };
  const button = (label: string) => Array.from(host.querySelectorAll('button')).find((b) => b.textContent === label);

  describe('plan page', () => {
    async function render() {
      await act(async () => {
        root.render(<SubscriptionPage params={{ locale: 'zh' }} />);
      });
    }

    it('offers Alipay next to WeChat Pay, named by provider (method.alipay) and otherwise by kind', async () => {
      await render();
      await click(button('buy'));
      expect(text()).toContain('chooseMethod');
      expect(button('method.alipay')).toBeTruthy();
      expect(button('method.native_qr')).toBeTruthy(); // no method.wechat_pay key: the kind's name
    });

    it('Alipay alone: one button, "Pay with Alipay"', async () => {
      plansState.value = { ...PLANS, providers: [PLANS.providers[1]] };
      await render();
      expect(text()).toContain('payWith');
      expect(host.querySelector('[data-testid="no-method-line"]')).toBeNull();
    });

    it('a phone is not offered Alipay', async () => {
      Object.defineProperty(window.navigator, 'userAgent', { value: IPHONE, configurable: true });
      plansState.value = { ...PLANS, providers: [PLANS.providers[1]] };
      await render();
      expect(host.querySelector('[data-testid="no-method-line"]')).toBeTruthy();
    });

    it('on create: remembers the order for this tab, says it is leaving, and opens the address as sent, in the same tab', async () => {
      createOrder.mockResolvedValue({ success: true, data: redirectOrder('awaiting_payment') });
      await render();
      await click(button('buy'));
      await click(button('method.alipay'));
      expect(createOrder).toHaveBeenCalledWith('pack_a', 'alipay');
      expect(window.sessionStorage.getItem(REDIRECT_ORDER_KEY)).toBe('ord_ali');
      expect(go).toHaveBeenCalledWith(URL1);
      expect(push).not.toHaveBeenCalled();
      expect(text()).toContain('redirecting');
      // Never in the address, never a cookie.
      expect(document.cookie).not.toContain('ord_ali');
    });

    it('review P2: Back from the provider page (restored from the cache) gives a usable Buy again', async () => {
      createOrder.mockResolvedValue({ success: true, data: redirectOrder('awaiting_payment') });
      await render();
      await click(button('buy'));
      await click(button('method.alipay'));
      expect(text()).toContain('redirecting');
      // A plain page show (not from the cache) changes nothing.
      await restoreFromCache(false);
      expect(text()).toContain('redirecting');
      await restoreFromCache(true);
      expect(text()).not.toContain('redirecting');
      const buy = button('buy');
      expect(buy?.disabled).toBe(false);
      // Buying again works (the server answers with the same open order).
      await click(buy);
      await click(button('method.alipay'));
      expect(createOrder).toHaveBeenCalledTimes(2);
      expect(go).toHaveBeenCalledTimes(2);
    });

    it('a QR order still opens the payment screen, and remembers nothing', async () => {
      createOrder.mockResolvedValue({ success: true, data: { ...redirectOrder('awaiting_payment'), order_id: 'ord_qr', payment_instructions: { kind: 'native_qr', code_url: 'weixin://x' } } });
      await render();
      await click(button('buy'));
      await click(button('method.native_qr'));
      expect(push).toHaveBeenCalledWith('/zh/orders/ord_qr');
      expect(go).not.toHaveBeenCalled();
      expect(window.sessionStorage.getItem(REDIRECT_ORDER_KEY)).toBeNull();
    });
  });

  describe('an open Alipay order shown again (/orders/{id})', () => {
    async function render() {
      await act(async () => {
        root.render(<OrderPage params={{ locale: 'zh', orderId: 'ord_ali' }} />);
      });
    }

    it('never leaves by itself: the order, the time left, Pay now and Cancel; no QR', async () => {
      setOrder('awaiting_payment');
      await render();
      expect(go).not.toHaveBeenCalled();
      expect(host.querySelector('[data-testid="order-amount"]')?.textContent).toMatch(/9\.90/);
      expect(host.querySelector('[data-testid="order-countdown"]')).toBeTruthy();
      expect(button('payNow')).toBeTruthy();
      expect(button('cancel')).toBeTruthy();
      expect(host.querySelector('[data-testid="payment-qr"]')).toBeNull();
    });

    it('Pay now reads the order again and opens its latest address, remembering the order', async () => {
      setOrder('awaiting_payment');
      getOrder.mockResolvedValue({ success: true, data: redirectOrder('awaiting_payment', { payment_instructions: { kind: 'redirect', redirect_url: URL2 } }) });
      await render();
      await click(button('payNow'));
      expect(getOrder).toHaveBeenCalledWith('ord_ali');
      expect(go).toHaveBeenCalledWith(URL2);
      expect(window.sessionStorage.getItem(REDIRECT_ORDER_KEY)).toBe('ord_ali');
    });

    it('review P2: Back from the provider page after Pay now: Pay now usable again, and the state asked for', async () => {
      setOrder('awaiting_payment');
      getOrder.mockResolvedValue({ success: true, data: redirectOrder('awaiting_payment') });
      await render();
      await click(button('payNow'));
      expect(button('payNow')?.disabled).toBe(true);
      await restoreFromCache(true);
      expect(button('payNow')?.disabled).toBe(false);
      expect(refresh).toHaveBeenCalled();
    });

    it('Pay now on an order that moved on stays, says so and refreshes the state', async () => {
      setOrder('awaiting_payment');
      getOrder.mockResolvedValue({ success: true, data: redirectOrder('done', { payment_instructions: null }) });
      await render();
      await click(button('payNow'));
      expect(go).not.toHaveBeenCalled();
      expect(refresh).toHaveBeenCalled();
      expect(text()).toContain('channelDown');
    });

    it('no address on the order (saved without payment details): says it was started elsewhere, keeps Cancel', async () => {
      setOrder('awaiting_payment', { payment_instructions: { kind: 'redirect', redirect_url: null } });
      await render();
      expect(host.querySelector('[data-testid="order-elsewhere"]')).toBeTruthy();
      expect(button('payNow')).toBeUndefined();
      expect(button('cancel')).toBeTruthy();
    });
  });

  describe('the return page (/checkout/return)', () => {
    async function render() {
      await act(async () => {
        root.render(<CheckoutReturnPage params={{ locale: 'zh' }} />);
      });
    }

    it('no order remembered: cannot tell which order, with a way to Payments; never guesses one', async () => {
      await render();
      expect(host.querySelector('[data-testid="return-no-order"]')?.textContent).toBe('returnNoOrder');
      expect(host.querySelector('a[href="/zh/payments"]')).toBeTruthy();
      expect(orderHook.ids).toEqual([]);
      expect(go).not.toHaveBeenCalled();
    });

    it('paid: the remembered order is read and its own state shows the outcome', async () => {
      window.sessionStorage.setItem(REDIRECT_ORDER_KEY, 'ord_ali');
      setOrder('done', { credits_added: 500, new_balance: 501 });
      await render();
      expect(orderHook.ids).toContain('ord_ali');
      expect(host.querySelector('[data-testid="order-page"]')?.getAttribute('data-state')).toBe('done');
      expect(text()).toContain('doneTitle');
      // Review P3: once final, the order is forgotten for this tab; a later visit says it cannot tell.
      expect(window.sessionStorage.getItem(REDIRECT_ORDER_KEY)).toBeNull();
    });

    it('an order still waiting stays remembered (the page may be refreshed while the payment arrives)', async () => {
      window.sessionStorage.setItem(REDIRECT_ORDER_KEY, 'ord_ali');
      setOrder('awaiting_payment');
      await render();
      expect(window.sessionStorage.getItem(REDIRECT_ORDER_KEY)).toBe('ord_ali');
    });

    it('not paid yet: waiting, never paid, never sent back to the provider (a refresh cannot loop)', async () => {
      window.sessionStorage.setItem(REDIRECT_ORDER_KEY, 'ord_ali');
      setOrder('awaiting_payment');
      await render();
      expect(host.querySelector('[data-testid="order-waiting"]')?.textContent).toBe('waiting');
      expect(text()).not.toContain('doneTitle');
      expect(button('payNow')).toBeUndefined();
      expect(go).not.toHaveBeenCalled();
      // A refresh renders the same page again: still no navigation.
      act(() => root.unmount());
      root = createRoot(host);
      await render();
      expect(go).not.toHaveBeenCalled();
    });

    it('the provider query values are not read: the order comes from the tab, not the address', async () => {
      window.history.replaceState(null, '', '/zh/checkout/return?out_trade_no=ord_other&trade_status=TRADE_SUCCESS');
      window.sessionStorage.setItem(REDIRECT_ORDER_KEY, 'ord_ali');
      setOrder('awaiting_payment');
      await render();
      expect(orderHook.ids).not.toContain('ord_other');
      expect(text()).not.toContain('doneTitle');
      window.history.replaceState(null, '', '/');
    });

    it('expired and cancelled show their own outcome', async () => {
      window.sessionStorage.setItem(REDIRECT_ORDER_KEY, 'ord_ali');
      setOrder('expired');
      await render();
      expect(text()).toContain('expired');
      setOrder('cancelled');
      await render();
      expect(text()).toContain('cancelledTitle');
    });
  });
});
