import { describe, expect, it } from 'vitest';
import {
  completableKinds,
  completesMethod,
  deviceKind,
  formatCountdown,
  isFinal,
  noMethodLineKey,
  offeredMethods,
  orderErrorKind,
  orderPlans,
  orderState,
  parseUtc,
  pollDelayMs,
  secondsLeft,
  shouldKeepPolling,
  showsListPrice,
  subscriptionEndShown,
  type PlanOut,
} from './checkout';

const order = (over: Record<string, unknown> = {}) => ({
  state: '',
  payment_status: 'pending',
  fulfillment_status: 'pending',
  expired: false,
  ...over,
});

describe('KAZI-1650 order state', () => {
  it('uses the state the server names', () => {
    expect(orderState(order({ state: 'received', payment_status: 'pending' }))).toBe('received');
  });

  it.each([
    [{ payment_status: 'pending' }, 'awaiting_payment'],
    [{ payment_status: 'pending', expired: true }, 'expired'],
    [{ payment_status: 'paid', fulfillment_status: 'pending' }, 'received'],
    [{ payment_status: 'paid', fulfillment_status: 'retry_pending' }, 'received'],
    [{ payment_status: 'paid', fulfillment_status: 'fulfilled' }, 'done'],
    [{ payment_status: 'paid', fulfillment_status: 'manual_review' }, 'needs_help'],
    [{ payment_status: 'failed' }, 'failed'],
    [{ payment_status: 'refunded' }, 'refunded'],
    [{ payment_status: 'cancelled' }, 'cancelled'],
  ])('derives the state when none is named: %j', (fields, expected) => {
    expect(orderState(order(fields))).toBe(expected);
  });

  it('never reads an unknown state as paid-and-done or as failed', () => {
    expect(orderState(order({ state: 'brand_new', payment_status: 'something_new' }))).toBe('received');
  });

  it('knows which states are final', () => {
    expect(['done', 'cancelled', 'failed', 'refunded', 'needs_help'].every((s) => isFinal(s as never))).toBe(true);
    expect(['awaiting_payment', 'received', 'expired'].some((s) => isFinal(s as never))).toBe(false);
  });
});

describe('KAZI-1650 time', () => {
  it('reads a date-time with no zone suffix as UTC, never as local time', () => {
    expect(parseUtc('2026-12-10T10:00:00')?.toISOString()).toBe('2026-12-10T10:00:00.000Z');
    expect(parseUtc('2026-12-10T10:00:00+00:00')?.toISOString()).toBe('2026-12-10T10:00:00.000Z');
    expect(parseUtc('2026-12-10T18:00:00+08:00')?.toISOString()).toBe('2026-12-10T10:00:00.000Z');
    expect(parseUtc(null)).toBeNull();
    expect(parseUtc('not a date')).toBeNull();
  });

  it('counts down to the order expiry and stops at zero', () => {
    const now = Date.parse('2026-12-10T10:00:00Z');
    expect(secondsLeft('2026-12-10T10:30:00+00:00', now)).toBe(1800);
    expect(secondsLeft('2026-12-10T09:59:00+00:00', now)).toBe(0);
    expect(secondsLeft(undefined, now)).toBeNull();
  });

  it('corrects for a device clock that is wrong when the server skew is known', () => {
    const now = Date.parse('2026-12-10T10:00:00Z');
    expect(secondsLeft('2026-12-10T10:30:00+00:00', now, 60_000)).toBe(1740);
  });

  it('formats minutes and seconds', () => {
    expect(formatCountdown(1800)).toBe('30:00');
    expect(formatCountdown(65)).toBe('01:05');
    expect(formatCountdown(-3)).toBe('00:00');
  });

  it('polls every 2 seconds for the first 30 seconds, then every 3', () => {
    expect(pollDelayMs(0)).toBe(2000);
    expect(pollDelayMs(29_999)).toBe(2000);
    expect(pollDelayMs(30_000)).toBe(3000);
  });
});

describe('KAZI-1650 when to stop asking', () => {
  const end = '2026-12-10T10:30:00+00:00';
  const at = (iso: string) => Date.parse(iso);

  it('keeps asking while awaiting payment and for 2 minutes past the expiry', () => {
    expect(shouldKeepPolling('awaiting_payment', { expires_at: end }, at('2026-12-10T10:10:00Z'))).toBe(true);
    expect(shouldKeepPolling('expired', { expires_at: end }, at('2026-12-10T10:31:59Z'))).toBe(true);
    expect(shouldKeepPolling('expired', { expires_at: end }, at('2026-12-10T10:32:01Z'))).toBe(false);
  });

  it('asks about a paid order until it is done, however late', () => {
    expect(shouldKeepPolling('received', { expires_at: end }, at('2026-12-10T12:00:00Z'))).toBe(true);
  });

  it('stops at a final state', () => {
    expect(shouldKeepPolling('done', { expires_at: end }, at('2026-12-10T10:10:00Z'))).toBe(false);
    expect(shouldKeepPolling('cancelled', { expires_at: end }, at('2026-12-10T10:10:00Z'))).toBe(false);
  });
});

describe('KAZI-1650 which methods this device offers', () => {
  const providers = [
    { provider_id: 'wechat_pay', currency: 'CNY', kind: 'native_qr' },
    { provider_id: 'wechat_pay_jsapi', currency: 'CNY', kind: 'jsapi' },
  ];
  const DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
  const WECHAT = 'Mozilla/5.0 (Linux; Android 13) MicroMessenger/8.0.40 Mobile';

  it('classifies the device', () => {
    expect(deviceKind(DESKTOP, false)).toBe('desktop');
    expect(deviceKind(IPHONE, false)).toBe('mobile');
    expect(deviceKind(WECHAT, false)).toBe('wechat');
    expect(deviceKind(DESKTOP, true)).toBe('telegram');
  });

  it('offers only what the device completes: the QR on a desktop browser, the Mini Program method never on the web', () => {
    expect(offeredMethods(providers, 'desktop').map((p) => p.provider_id)).toEqual(['wechat_pay']);
    expect(offeredMethods(providers, 'mobile')).toEqual([]);
    expect(offeredMethods(providers, 'wechat')).toEqual([]);
    expect(offeredMethods(providers, 'telegram')).toEqual([]);
    // KAZI-1756: a desktop browser also completes `redirect` (Alipay's desktop-website payment); a phone still gets neither.
    expect(completableKinds('desktop')).toEqual(['native_qr', 'redirect']);
    expect(completableKinds('mobile')).toEqual([]);
  });

  it('KAZI-1776: Stripe (`redirect`) completes on a phone browser too; Alipay (`redirect`) stays on the desktop', () => {
    const stripe = { provider_id: 'stripe', kind: 'redirect', currency: 'USD' } as (typeof providers)[number];
    const alipay = { provider_id: 'alipay', kind: 'redirect', currency: 'CNY' } as (typeof providers)[number];
    expect(offeredMethods([stripe], 'desktop').map((p) => p.provider_id)).toEqual(['stripe']);
    expect(offeredMethods([stripe], 'mobile').map((p) => p.provider_id)).toEqual(['stripe']);
    expect(offeredMethods([stripe], 'wechat')).toEqual([]);
    expect(offeredMethods([stripe], 'telegram')).toEqual([]);
    expect(offeredMethods([alipay], 'desktop').map((p) => p.provider_id)).toEqual(['alipay']);
    expect(offeredMethods([alipay], 'mobile')).toEqual([]);
  });

  it('KAZI-1776: an unknown provider keeps the stricter `kind` rule instead of being offered somewhere it may not work', () => {
    const other = { provider_id: 'someone_new', kind: 'redirect', currency: 'USD' };
    expect(completesMethod(other, 'desktop')).toBe(true);
    expect(completesMethod(other, 'mobile')).toBe(false);
    expect(completesMethod({ provider_id: 'someone_new', kind: 'jsapi' }, 'desktop')).toBe(false);
  });

  it('KAZI-1776: with Stripe offered, a phone no longer gets the "no method" line, and an iPhone Safari is `mobile`', () => {
    expect(deviceKind(IPHONE, false)).toBe('mobile');
    expect(completesMethod({ provider_id: 'stripe', kind: 'redirect' }, deviceKind(IPHONE, false))).toBe(true);
  });

  it('names the line shown in place of the button', () => {
    expect(noMethodLineKey('mobile')).toBe('useMiniProgram');
    expect(noMethodLineKey('wechat')).toBe('useMiniProgram');
    expect(noMethodLineKey('telegram')).toBe('useDesktop');
    expect(noMethodLineKey('desktop')).toBe('methodUnavailable');
  });
});

describe('KAZI-1650 plans', () => {
  const plan = (id: string, kind: string, price = '10.00', list = '10.00'): PlanOut => ({
    plan_id: id, family: id, kind, currency: 'CNY', list_price: list, pay_pct: 100, price, credits: 100,
  });

  it('keeps the server order, or puts the packs first without reordering anything else', () => {
    const plans = [plan('pro', 'subscription'), plan('max', 'subscription'), plan('pack1', 'pack'), plan('pack2', 'pack')];
    expect(orderPlans(plans, false).map((p) => p.plan_id)).toEqual(['pro', 'max', 'pack1', 'pack2']);
    expect(orderPlans(plans, true).map((p) => p.plan_id)).toEqual(['pack1', 'pack2', 'pro', 'max']);
  });

  it('strikes the list price only when it is above the price, with no arithmetic', () => {
    expect(showsListPrice(plan('a', 'pack', '9.90', '29.90'))).toBe(true);
    expect(showsListPrice(plan('a', 'pack', '29.90', '29.90'))).toBe(false);
  });

  it('prints no end date when the period is already past', () => {
    const sub = { plan_id: 'pro', family: 'pro', status: 'active', period_start: '2026-11-01T00:00:00', period_end: '2026-12-20T00:00:00', period_over: false };
    const now = Date.parse('2026-12-10T00:00:00Z');
    expect(subscriptionEndShown(sub, now)?.toISOString()).toBe('2026-12-20T00:00:00.000Z');
    expect(subscriptionEndShown({ ...sub, period_end: '2026-12-01T00:00:00' }, now)).toBeNull();
    expect(subscriptionEndShown({ ...sub, period_over: true }, now)).toBeNull();
    expect(subscriptionEndShown(null, now)).toBeNull();
  });
});

describe('KAZI-1650 order errors', () => {
  it.each([
    [{ status: 422, errorCode: 'PLAN_NOT_AVAILABLE' }, 'planUnavailable'],
    [{ status: 422, errorCode: 'PROVIDER_NOT_AVAILABLE' }, 'methodUnavailable'],
    [{ status: 409, errorCode: 'NEXT_PERIOD_ALREADY_ORDERED' }, 'nextPeriodPaid'],
    [{ status: 502, errorCode: 'PAYMENT_CHANNEL_UNAVAILABLE' }, 'channelDown'],
    [{ errorCode: 'NETWORK_ERROR' }, 'networkError'],
    [{ status: 404 }, 'channelDown'],
    [{ status: 500 }, 'generic'],
  ])('%j → %s', (res, expected) => {
    expect(orderErrorKind(res)).toBe(expected);
  });
});
