/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const listOrders = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api-client', () => ({ listOrders: (...a: unknown[]) => listOrders(...a) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/en/payments',
  useSearchParams: () => new URLSearchParams(''),
}));
vi.mock('next-intl', () => ({
  useTranslations: () => {
    const t = (key: string) => key;
    t.has = () => true;
    return t;
  },
}));
vi.mock('@/hooks/use-plans', () => ({
  usePlans: () => ({
    data: { currency: 'CNY', plans: [{ plan_id: 'pro_beta', family: 'pro', kind: 'subscription', currency: 'CNY', list_price: '29.90', pay_pct: 10, price: '2.99', credits: 3000, period: 'month' }], providers: [] },
    loading: false, failed: false, reload: vi.fn(),
  }),
}));

import PaymentsPage from '@/app/[locale]/(workspace)/payments/page';

const row = (id: string, state: string, extra: Record<string, unknown> = {}) => ({
  order_id: id, state, plan_id: 'pro_beta', plan_family: 'pro', currency: 'CNY', amount: '2.99',
  provider_id: 'wechat_pay', created_at: '2026-12-10T10:00:00+00:00', paid_at: null, ...extra,
});

describe('KAZI-1650 payments history (/payments)', () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });
  beforeEach(() => {
    listOrders.mockReset();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  async function render() {
    await act(async () => {
      root.render(<PaymentsPage params={{ locale: 'en' }} />);
    });
  }

  it('lists the orders as the server gives them, with name, amount, date and a state label', async () => {
    listOrders.mockResolvedValue({ success: true, data: { orders: [row('ord_2', 'awaiting_payment'), row('ord_1', 'done', { paid_at: '2026-12-10T10:05:00+00:00' })], next_before: null } });
    await render();
    const items = host.querySelectorAll('[data-testid="payments-list"] li');
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain('family.pro');
    expect(items[0].textContent).toMatch(/2\.99/);
    expect(Array.from(host.querySelectorAll('[data-testid="payment-state"]')).map((e) => e.textContent)).toEqual(['state.awaiting_payment', 'state.done']);
  });

  it('an open order returns to its payment screen; any other row opens its detail', async () => {
    listOrders.mockResolvedValue({ success: true, data: { orders: [row('ord_2', 'awaiting_payment'), row('ord_1', 'done', { paid_at: '2026-12-10T10:05:00+00:00' })], next_before: null } });
    await render();
    const items = host.querySelectorAll('[data-testid="payments-list"] li');
    expect(items[0].querySelector('a')?.getAttribute('href')).toBe('/en/orders/ord_2');
    expect(items[1].querySelector('a')).toBeNull();
    await act(async () => (items[1].querySelector('button') as HTMLButtonElement).click());
    const detail = host.querySelector('[data-testid="payment-detail"]');
    expect(detail?.textContent).toContain('ord_1');
    expect(detail?.textContent).toContain('paid');
  });

  it('never shows the internal id of a plan that is no longer sold', async () => {
    listOrders.mockResolvedValue({ success: true, data: { orders: [row('ord_0', 'done', { plan_id: 'pkg_interview_5', plan_family: null })], next_before: null } });
    await render();
    const text = host.querySelector('[data-testid="payments-list"]')?.textContent ?? '';
    expect(text).toContain('pastOrder');
    expect(text).not.toContain('pkg_interview_5');
  });

  it('pages by the server cursor', async () => {
    listOrders.mockResolvedValueOnce({ success: true, data: { orders: [row('ord_3', 'done')], next_before: 'cur_1' } });
    listOrders.mockResolvedValueOnce({ success: true, data: { orders: [row('ord_2', 'expired')], next_before: null } });
    await render();
    const more = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'loadMore') as HTMLButtonElement;
    await act(async () => more.click());
    expect(listOrders).toHaveBeenLastCalledWith('cur_1');
    expect(host.querySelectorAll('[data-testid="payments-list"] li')).toHaveLength(2);
    expect(Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'loadMore')).toBeUndefined();
  });

  it('a failed "show more" says so and keeps the rows and the button', async () => {
    listOrders.mockResolvedValueOnce({ success: true, data: { orders: [row('ord_3', 'done')], next_before: 'cur_1' } });
    listOrders.mockResolvedValueOnce({ success: false, errorCode: 'NETWORK_ERROR' });
    await render();
    const more = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'loadMore') as HTMLButtonElement;
    await act(async () => more.click());
    expect(host.querySelector('[data-testid="payments-more-failed"]')).not.toBeNull();
    expect(host.querySelectorAll('[data-testid="payments-list"] li')).toHaveLength(1);
    expect(Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'loadMore')).toBeDefined();
  });

  it('empty: says so with a way to the plans; a failure: says so with a retry', async () => {
    listOrders.mockResolvedValue({ success: true, data: { orders: [], next_before: null } });
    await render();
    expect(host.querySelector('[data-testid="payments-empty"]')?.textContent).toContain('empty');
    expect(host.querySelector('[data-testid="payments-empty"] a')?.getAttribute('href')).toBe('/en/subscription');

    act(() => root.unmount());
    root = createRoot(host);
    listOrders.mockResolvedValue({ success: false, errorCode: 'NETWORK_ERROR' });
    await render();
    expect(host.textContent).toContain('loadFailed');
    expect(host.textContent).toContain('tryAgain');
  });

  it('an unknown state from a newer server is shown, not hidden or read as paid', async () => {
    listOrders.mockResolvedValue({ success: true, data: { orders: [row('ord_9', 'brand_new')], next_before: null } });
    await render();
    expect(host.querySelector('[data-testid="payment-state"]')?.textContent).toBe('state.received');
  });
});
