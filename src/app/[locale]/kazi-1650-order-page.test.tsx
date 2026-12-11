/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const replace = vi.hoisted(() => vi.fn());
const orderHook = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const cancel = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
const summary = vi.hoisted(() => ({ value: { data: null as unknown } }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace }),
  usePathname: () => '/en/orders/ord_1',
  useSearchParams: () => new URLSearchParams(''),
}));
vi.mock('next-intl', () => ({
  useTranslations: () => {
    const t = (key: string) => key;
    t.has = () => true;
    return t;
  },
}));
vi.mock('@/hooks/use-order', () => ({ useOrder: () => orderHook.value }));
vi.mock('@/hooks/use-plans', () => ({
  usePlans: () => ({
    data: { currency: 'CNY', plans: [{ plan_id: 'pro_beta', family: 'pro', kind: 'subscription', currency: 'CNY', list_price: '29.90', pay_pct: 10, price: '2.99', credits: 3000, period: 'month' }], providers: [] },
    loading: false, failed: false, reload: vi.fn(),
  }),
  useAccountSummary: () => ({ ...summary.value, failed: false, reload: vi.fn() }),
}));

import OrderPage from '@/app/[locale]/(workspace)/orders/[orderId]/page';

function setOrder(state: string | null, order: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
  orderHook.value = {
    order: state ? { order_id: 'ord_1', state, payment_status: 'pending', fulfillment_status: 'pending', plan_id: 'pro_beta', currency: 'CNY', amount: '2.99', expires_at: new Date(Date.now() + 25 * 60_000).toISOString(), ...order } : null,
    state, loadFailed: false, notFound: false, offline: false, cancelling: false, cancel, startedAt: Date.now(), refresh, ...extra,
  };
}

describe('KAZI-1650 payment screen (/orders/{id})', () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });
  beforeEach(() => {
    replace.mockReset();
    cancel.mockReset();
    refresh.mockReset();
    summary.value = { data: null };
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
      root.render(<OrderPage params={{ locale: 'en', orderId: 'ord_1' }} />);
    });
  }
  const text = () => host.textContent ?? '';
  const page = () => host.querySelector('[data-testid="order-page"]');

  it('awaiting payment: the plan, the order amount, the QR with a text alternative, the countdown and Cancel', async () => {
    setOrder('awaiting_payment', { payment_instructions: { kind: 'native_qr', code_url: 'weixin://wxpay/bizpayurl?pr=abc123' } });
    await render();
    expect(page()?.getAttribute('data-state')).toBe('awaiting_payment');
    expect(text()).toContain('family.pro');
    expect(host.querySelector('[data-testid="order-amount"]')?.textContent).toMatch(/2\.99/);
    const qr = host.querySelector('[data-testid="payment-qr"]')!;
    expect(qr.getAttribute('aria-label')).toBe('qrAlt');
    expect(Number(qr.getAttribute('width'))).toBeGreaterThanOrEqual(200);
    expect(host.querySelector('[data-testid="order-countdown"]')?.textContent).toBe('expiresIn');
    expect(text()).toContain('scanInstruction');
    expect(text()).toContain('cancel');
    // The QR offers no save or share control.
    expect(host.querySelector('a[download], button[aria-label*="save" i], button[aria-label*="share" i]')).toBeNull();
  });

  it('draws the QR dark on white with a quiet zone of four modules', async () => {
    setOrder('awaiting_payment', { payment_instructions: { kind: 'native_qr', code_url: 'weixin://wxpay/bizpayurl?pr=abc123' } });
    await render();
    const qr = host.querySelector('[data-testid="payment-qr"]')!;
    const [, , total] = (qr.getAttribute('viewBox') ?? '').split(' ').map(Number);
    const rects = Array.from(qr.querySelectorAll('rect'));
    expect(rects[0].getAttribute('fill')).toBe('#ffffff');
    const dark = rects.slice(1);
    expect(dark.length).toBeGreaterThan(50);
    expect(dark.every((r) => r.getAttribute('fill') === '#000000')).toBe(true);
    const xs = dark.map((r) => Number(r.getAttribute('x')));
    const ys = dark.map((r) => Number(r.getAttribute('y')));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(4);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(4);
    expect(Math.max(...xs) + 1).toBeLessThanOrEqual(total - 4);
  });

  it('an open order this device cannot pay (jsapi, or no instructions) says so and keeps Cancel', async () => {
    for (const instructions of [{ kind: 'jsapi' }, undefined]) {
      setOrder('awaiting_payment', instructions ? { payment_instructions: instructions } : {});
      await render();
      expect(host.querySelector('[data-testid="payment-qr"]')).toBeNull();
      expect(host.querySelector('[data-testid="order-elsewhere"]')?.textContent).toBe('startedElsewhere');
      expect(text()).toContain('cancel');
      expect(host.querySelector('[data-testid="order-countdown"]')).toBeNull();
      await act(async () => root.render(<div />));
    }
  });

  it('at the end of the countdown with the server still saying open, the QR is not left under a stopped 00:00', async () => {
    setOrder('awaiting_payment', { expires_at: new Date(Date.now() - 5_000).toISOString(), payment_instructions: { kind: 'native_qr', code_url: 'weixin://x' } });
    await render();
    expect(host.querySelector('[data-testid="order-countdown"]')).toBeNull();
    expect(host.querySelector('[data-testid="order-checking"]')?.textContent).toBe('checking');
    expect(refresh).toHaveBeenCalled();
  });

  it('when the order is expired the QR is gone at once, not left under a message', async () => {
    setOrder('expired', { expired: true, payment_instructions: { kind: 'native_qr', code_url: 'weixin://x' } });
    await render();
    expect(host.querySelector('[data-testid="payment-qr"]')).toBeNull();
    expect(text()).toContain('expired');
    expect(text()).toContain('buyAgain');
  });

  it('received: no error styling and no success claim; the credits are being added', async () => {
    setOrder('received', { payment_status: 'paid' });
    await render();
    expect(text()).toContain('received');
    expect(text()).not.toContain('doneTitle');
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.querySelector('[data-testid="payment-qr"]')).toBeNull();
  });

  it('done: what was added and the balance, and the way back; a late payment says so', async () => {
    setOrder('done', { payment_status: 'paid', fulfillment_status: 'fulfilled', credits_added: 3000, new_balance: 3120, paid_late: true });
    await render();
    expect(text()).toContain('doneTitle');
    expect(text()).toContain('creditsAdded');
    expect(text()).toContain('newBalance');
    expect(text()).toContain('paidLate');
    expect(text()).toContain('viewPayments');
  });

  it('done, a subscription for the next period: names the start date from the summary', async () => {
    summary.value = { data: { credits: { balance: 1 }, subscription: null, next_period_order: { order_id: 'ord_1', starts_at: '2027-01-01T00:00:00' } } };
    setOrder('done', { payment_status: 'paid', fulfillment_status: 'fulfilled', effective: 'next_period' });
    await render();
    expect(text()).toContain('nextPeriodTitle');
    expect(text()).toContain('nextPeriodStarts');
  });

  it('needs help: money received, the order number to quote, support', async () => {
    setOrder('needs_help', { payment_status: 'paid', fulfillment_status: 'manual_review' });
    await render();
    expect(text()).toContain('needsHelp');
    expect(text()).toContain('ord_1');
    expect(text()).toContain('contactSupport');
  });

  it('failed offers to buy again and support', async () => {
    setOrder('failed', { payment_status: 'failed' });
    await render();
    expect(text()).toContain('failed');
    expect(text()).toContain('buyAgain');
    expect(text()).toContain('contactSupport');
  });

  it('cancel: back to the plan page when the order is cancelled; stays when it had moved on', async () => {
    setOrder('awaiting_payment', { payment_instructions: { kind: 'native_qr', code_url: 'weixin://x' } });
    await render();
    const button = () => Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'cancel') as HTMLButtonElement;
    cancel.mockResolvedValueOnce('cancelled');
    await act(async () => button().click());
    expect(replace).toHaveBeenCalledWith('/en/subscription');

    replace.mockReset();
    cancel.mockResolvedValueOnce('moved_on');
    await act(async () => button().click());
    expect(replace).not.toHaveBeenCalled();
  });

  it('a cancel the server could not carry out says the channel is down and keeps the order', async () => {
    setOrder('awaiting_payment', { payment_instructions: { kind: 'native_qr', code_url: 'weixin://x' } });
    await render();
    cancel.mockResolvedValueOnce('failed');
    await act(async () => (Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'cancel') as HTMLButtonElement).click());
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('channelDown');
    expect(host.querySelector('[data-testid="payment-qr"]')).not.toBeNull();
  });

  it('loading, a failed load with a retry, and an order that is not found', async () => {
    setOrder(null);
    await render();
    expect(host.querySelector('[data-testid="order-loading"]')).not.toBeNull();

    act(() => root.unmount());
    root = createRoot(host);
    setOrder(null, {}, { loadFailed: true });
    await render();
    expect(text()).toContain('loadFailed');
    expect(text()).toContain('tryAgain');

    act(() => root.unmount());
    root = createRoot(host);
    setOrder(null, {}, { notFound: true });
    await render();
    expect(text()).toContain('notFound');
  });

  it('says so while offline', async () => {
    setOrder('awaiting_payment', { payment_instructions: { kind: 'native_qr', code_url: 'weixin://x' } }, { offline: true });
    await render();
    expect(text()).toContain('offlineWaiting');
  });
});
