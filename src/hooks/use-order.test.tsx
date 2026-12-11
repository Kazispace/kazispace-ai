/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const getOrder = vi.hoisted(() => vi.fn());
const cancelOrder = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api-client', () => ({
  getOrder: (...a: unknown[]) => getOrder(...a),
  cancelOrder: (...a: unknown[]) => cancelOrder(...a),
}));

import { useOrder } from '@/hooks/use-order';

type Hook = ReturnType<typeof useOrder>;
let latest: Hook;
function Probe({ id }: { id: string }) {
  latest = useOrder(id);
  return null;
}

const awaiting = (extra: Record<string, unknown> = {}) => ({
  success: true,
  data: {
    order_id: 'ord_1', state: 'awaiting_payment', payment_status: 'pending', fulfillment_status: 'pending',
    expires_at: new Date(Date.now() + 30 * 60_000).toISOString(), ...extra,
  },
});

describe('KAZI-1650 useOrder: waiting for the result', () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });
  beforeEach(() => {
    vi.useFakeTimers();
    getOrder.mockReset();
    cancelOrder.mockReset();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  async function mount() {
    await act(async () => {
      root.render(<Probe id="ord_1" />);
    });
  }
  async function advance(ms: number) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  }

  it('asks at once, then every 2 seconds for the first 30 seconds, then every 3', async () => {
    getOrder.mockResolvedValue(awaiting());
    await mount();
    expect(getOrder).toHaveBeenCalledTimes(1);
    await advance(2000);
    expect(getOrder).toHaveBeenCalledTimes(2);
    await advance(2000 * 14); // up to 30 s
    expect(getOrder.mock.calls.length).toBe(16);
    const before = getOrder.mock.calls.length;
    await advance(3000);
    expect(getOrder.mock.calls.length).toBe(before + 1);
    await advance(2000); // 2 s after that is not yet the next 3 s tick
    expect(getOrder.mock.calls.length).toBe(before + 1);
  });

  it('stops at a final state and never guesses one', async () => {
    getOrder.mockResolvedValueOnce(awaiting());
    getOrder.mockResolvedValue({ success: true, data: { order_id: 'ord_1', state: 'done', payment_status: 'paid', fulfillment_status: 'fulfilled', credits_added: 500 } });
    await mount();
    expect(latest.state).toBe('awaiting_payment');
    await advance(2000);
    expect(latest.state).toBe('done');
    const n = getOrder.mock.calls.length;
    await advance(20_000);
    expect(getOrder.mock.calls.length).toBe(n);
  });

  it('does not ask while the tab is hidden and asks at once when it becomes visible', async () => {
    getOrder.mockResolvedValue(awaiting());
    await mount();
    const n = getOrder.mock.calls.length;
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await advance(10_000);
    expect(getOrder.mock.calls.length).toBe(n);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(getOrder.mock.calls.length).toBe(n + 1);
  });

  it('keeps asking for 2 minutes after the expiry in case the payment arrives, then stops', async () => {
    const expired = { state: 'expired', payment_status: 'pending', expired: true, expires_at: new Date(Date.now() - 60_000).toISOString() };
    getOrder.mockResolvedValue({ success: true, data: { order_id: 'ord_1', fulfillment_status: 'pending', ...expired } });
    await mount();
    expect(latest.state).toBe('expired');
    const n = getOrder.mock.calls.length;
    await advance(10_000);
    expect(getOrder.mock.calls.length).toBeGreaterThan(n); // still asking: 1 minute past expiry
    await advance(120_000); // now more than 2 minutes past
    const settled = getOrder.mock.calls.length;
    await advance(30_000);
    expect(getOrder.mock.calls.length).toBe(settled);
  });

  it('shows a payment that lands after the order expired', async () => {
    getOrder.mockResolvedValueOnce({ success: true, data: { order_id: 'ord_1', state: 'expired', payment_status: 'pending', fulfillment_status: 'pending', expired: true, expires_at: new Date(Date.now() - 30_000).toISOString() } });
    getOrder.mockResolvedValue({ success: true, data: { order_id: 'ord_1', state: 'done', payment_status: 'paid', fulfillment_status: 'fulfilled', paid_late: true } });
    await mount();
    await advance(2000);
    expect(latest.state).toBe('done');
    expect(latest.order?.paid_late).toBe(true);
  });

  it('a network failure keeps the last answer and keeps trying', async () => {
    getOrder.mockResolvedValueOnce(awaiting());
    getOrder.mockResolvedValueOnce({ success: false, errorCode: 'NETWORK_ERROR', error: 'Network error' });
    getOrder.mockResolvedValue(awaiting());
    await mount();
    await advance(2000);
    expect(latest.state).toBe('awaiting_payment');
    expect(latest.loadFailed).toBe(false);
    await advance(2000);
    expect(getOrder.mock.calls.length).toBe(3);
  });

  it('an order that does not exist is "not found", not an endless spinner', async () => {
    getOrder.mockResolvedValue({ success: false, status: 404, errorCode: 'ORDER_NOT_FOUND' });
    await mount();
    expect(latest.notFound).toBe(true);
    const n = getOrder.mock.calls.length;
    await advance(10_000);
    expect(getOrder.mock.calls.length).toBe(n);
  });

  it('cancelling shows what the server says: cancelled, or the real state when the order moved on', async () => {
    getOrder.mockResolvedValue(awaiting());
    await mount();
    cancelOrder.mockResolvedValueOnce({ success: true, data: { order_id: 'ord_1', state: 'cancelled', payment_status: 'cancelled', fulfillment_status: 'pending' } });
    let result = '';
    await act(async () => {
      result = await latest.cancel();
    });
    expect(result).toBe('cancelled');
    expect(latest.state).toBe('cancelled');

    cancelOrder.mockResolvedValueOnce({ success: true, data: { order_id: 'ord_1', state: 'received', payment_status: 'paid', fulfillment_status: 'pending' } });
    await act(async () => {
      result = await latest.cancel();
    });
    expect(result).toBe('moved_on');
    expect(latest.state).toBe('received');

    cancelOrder.mockResolvedValueOnce({ success: false, status: 502, errorCode: 'PAYMENT_CHANNEL_UNAVAILABLE' });
    await act(async () => {
      result = await latest.cancel();
    });
    expect(result).toBe('failed');
    expect(latest.state).toBe('received'); // unchanged when the server could not be reached
  });
});
