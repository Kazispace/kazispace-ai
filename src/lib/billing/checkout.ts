/**
 * KAZI-1650 — the logic of the plan page, the payment screen and the payments history.
 * Pure functions: no fetch, no React. The spec is `docs/patterns/plans-and-checkout.md`
 * (kazispace-ui, "Plans and checkout").
 */

// ── What the server sends (client API contract 2.7.0) ──────────────────────────────────────────

export interface PlanOut {
  plan_id: string;
  family: string;
  kind: string; // "subscription" | "pack"
  currency: string;
  list_price: string;
  pay_pct: number;
  price: string;
  credits: number;
  period?: string | null;
}

export interface ProviderOut {
  provider_id: string;
  currency: string;
  kind: string; // "native_qr" | "jsapi" | "redirect"
}

export interface PlansResponse {
  currency: string;
  plans: PlanOut[];
  providers: ProviderOut[];
}

export interface PaymentInstructions {
  provider_id?: string | null;
  kind?: string | null;
  code_url?: string | null;
  /** `redirect` (Alipay, client contract 2.12.0): the provider's page, opened with a full page navigation. */
  redirect_url?: string | null;
  expires_at?: string | null;
}

export interface OrderOut {
  order_id: string;
  state: string;
  payment_status: string;
  fulfillment_status: string;
  plan_id?: string | null;
  currency?: string | null;
  amount?: string | null;
  provider_id?: string | null;
  expires_at?: string | null;
  expired?: boolean | null;
  effective?: string | null;
  payment_instructions?: PaymentInstructions | null;
  created_at?: string | null;
  paid_at?: string | null;
  paid_late?: boolean | null;
  credits_added?: number | null;
  new_balance?: number | null;
}

export interface OrderListItem {
  order_id: string;
  state: string;
  plan_id?: string | null;
  plan_family?: string | null;
  currency: string;
  amount: string;
  provider_id?: string | null;
  created_at: string;
  paid_at?: string | null;
}

export interface OrderListResponse {
  orders: OrderListItem[];
  next_before: string | null;
}

export interface SubscriptionOut {
  plan_id: string;
  family: string;
  status: string;
  period_start: string;
  period_end: string;
  period_over: boolean;
}

export interface AccountSummary {
  /** The total, and where it came from (KAZI-1768: the Credits page shows the three parts). */
  credits: { balance: number; subscription?: number; purchased?: number; bonus?: number };
  subscription: SubscriptionOut | null;
  next_period_order: { order_id: string; starts_at: string } | null;
}

// ── The states a user can see ─────────────────────────────────────────────────────────────────

export type OrderState =
  | 'awaiting_payment'
  | 'received'
  | 'done'
  | 'expired'
  | 'cancelled'
  | 'needs_help'
  | 'failed'
  | 'refunded';

const STATES: ReadonlySet<string> = new Set([
  'awaiting_payment',
  'received',
  'done',
  'expired',
  'cancelled',
  'needs_help',
  'failed',
  'refunded',
]);

/**
 * The state to show. The server names it (`state`); an answer without one, or with one this build does not know,
 * is derived from the two status fields, never from the HTTP status (spec, "Waiting for the result").
 */
export function orderState(order: Pick<OrderOut, 'state' | 'payment_status' | 'fulfillment_status' | 'expired'>): OrderState {
  if (STATES.has(order.state)) return order.state as OrderState;
  switch (order.payment_status) {
    case 'pending':
      return order.expired ? 'expired' : 'awaiting_payment';
    case 'paid':
      if (order.fulfillment_status === 'fulfilled') return 'done';
      if (order.fulfillment_status === 'manual_review') return 'needs_help';
      return 'received';
    case 'failed':
      return 'failed';
    case 'refunded':
      return 'refunded';
    case 'cancelled':
      return 'cancelled';
    default:
      // A state nobody told us about must not read as "paid" or "failed": say what is known.
      return 'received';
  }
}

/** Nothing more will change: stop asking. `expired` and `received` are not final (a payment can still arrive). */
export function isFinal(state: OrderState): boolean {
  return state === 'done' || state === 'cancelled' || state === 'failed' || state === 'refunded' || state === 'needs_help';
}

/** An order the user can still pay: the payments list sends a tap on it back to its payment screen. */
export function isOpen(state: OrderState): boolean {
  return state === 'awaiting_payment';
}

// ── Time ──────────────────────────────────────────────────────────────────────────────────────

const HAS_OFFSET = /(Z|[+-]\d{2}:?\d{2})$/i;

/** A server date-time as a Date. One with no zone suffix means UTC (spec, "Which `expires_at`"). */
export function parseUtc(value: string | null | undefined): Date | null {
  if (!value) return null;
  const text = HAS_OFFSET.test(value) ? value : `${value}Z`;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Seconds left until `expiresAt`, 0 once past. `skewMs` is server time minus the device's, when known. */
export function secondsLeft(expiresAt: string | null | undefined, now: number, skewMs = 0): number | null {
  const end = parseUtc(expiresAt);
  if (!end) return null;
  return Math.max(0, Math.ceil((end.getTime() - (now + skewMs)) / 1000));
}

export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/** The moments the countdown is announced to a screen reader: 5 minutes, 1 minute, expiry (not every second). */
export const COUNTDOWN_ANNOUNCE_AT = [300, 60, 0] as const;

/** Every 2 seconds for the first 30 seconds, then every 3 (spec, "Waiting for the result"). */
export function pollDelayMs(elapsedMs: number): number {
  return elapsedMs < 30_000 ? 2_000 : 3_000;
}

/** A payment made just before the deadline can still arrive: keep asking this long past `expires_at`. */
export const POLL_TAIL_AFTER_EXPIRY_MS = 2 * 60 * 1000;

/** After this long in "received" the screen says it is taking longer than usual. */
export const RECEIVED_SLOW_AFTER_MS = 60_000;

/** Whether to keep asking: not final, and not past the tail after expiry. A paid order is asked about until it is done. */
export function shouldKeepPolling(
  state: OrderState,
  order: Pick<OrderOut, 'expires_at'>,
  now: number,
  skewMs = 0,
): boolean {
  if (isFinal(state)) return false;
  if (state === 'received') return true;
  const end = parseUtc(order.expires_at);
  if (!end) return state === 'awaiting_payment';
  return now + skewMs < end.getTime() + POLL_TAIL_AFTER_EXPIRY_MS;
}

// ── Which payment methods this device can complete ────────────────────────────────────────────

export type DeviceKind = 'desktop' | 'mobile' | 'wechat' | 'telegram';

/** What kind of device the page is on. A QR cannot be scanned by the phone that shows it. */
export function deviceKind(userAgent: string, isTelegramMiniApp: boolean): DeviceKind {
  if (isTelegramMiniApp) return 'telegram';
  if (/MicroMessenger/i.test(userAgent)) return 'wechat';
  if (/Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(userAgent)) return 'mobile';
  return 'desktop';
}

/**
 * The `kind`s of payment method this device completes. Only desktop Web pays in this version: `native_qr` (a QR
 * scanned on another device) and `redirect` (Alipay's desktop-website payment, KAZI-1756). A phone gets neither by
 * this `kind` rule, which is only the fallback: a provider's own row in `COMPLETES_ON` decides first (Stripe's
 * `redirect` completes on a phone), see `completesMethod`.
 */
export function completableKinds(device: DeviceKind): string[] {
  return device === 'desktop' ? ['native_qr', 'redirect'] : [];
}

/**
 * Where a provider's method completes, by `provider_id` (spec "Which provider on which device", KAZI-1776, Proposed).
 * The `kind` alone does not say it: Alipay's `redirect` is its desktop-website payment, Stripe's `redirect` is a page that
 * works on a phone too. Stripe is not offered in the WeChat in-app browser or the Telegram Mini App.
 */
const COMPLETES_ON: Record<string, DeviceKind[]> = {
  alipay: ['desktop'],
  stripe: ['desktop', 'mobile'],
};

/** Whether this device completes this method: the provider's own row, else the stricter `kind` rule (`completableKinds`). */
export function completesMethod(method: Pick<ProviderOut, 'provider_id' | 'kind'>, device: DeviceKind): boolean {
  const own = COMPLETES_ON[method.provider_id];
  if (own) return own.includes(device);
  return completableKinds(device).includes(method.kind);
}

/**
 * The copy keys under `checkout` that may name a method, best first: `method.<provider_id>` when that key exists
 * (`method.alipay`), otherwise `method.<kind>` (spec, "Copy").
 */
export function methodNameKeys(method: Pick<ProviderOut, 'provider_id' | 'kind'>): string[] {
  return [`method.${method.provider_id}`, `method.${method.kind}`];
}

// ── Leaving for the provider's page (`redirect`) ──────────────────────────────────────────────

/** Where the order being paid on the provider's page is remembered: this browser tab only (session storage). */
export const REDIRECT_ORDER_KEY = 'kazi.checkout.redirectOrder';

type TabStorage = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>;

/** Remember the order before the tab leaves for the provider's page. Never the address, never a cookie. */
export function rememberRedirectOrder(storage: TabStorage | null | undefined, orderId: string): void {
  try {
    storage?.setItem(REDIRECT_ORDER_KEY, orderId);
  } catch {
    /* storage refused (private mode, quota): the return page then says it cannot tell which order */
  }
}

/** The order this tab left to pay, or null. The return page never guesses one. */
export function recalledRedirectOrder(storage: TabStorage | null | undefined): string | null {
  try {
    const id = storage?.getItem(REDIRECT_ORDER_KEY);
    return id && id.trim() ? id : null;
  } catch {
    return null;
  }
}

/**
 * Forget the remembered order once it has reached a final state, so a later visit to the return page in this tab (a
 * bookmark, a typed address) says it cannot tell which order instead of showing an old one. Only that order is
 * forgotten: a newer one remembered meanwhile stays.
 */
export function forgetRedirectOrder(storage: TabStorage | null | undefined, orderId: string): void {
  try {
    if (storage?.getItem(REDIRECT_ORDER_KEY) === orderId) storage.removeItem?.(REDIRECT_ORDER_KEY);
  } catch {
    /* nothing to do */
  }
}

/** The address to open for a `redirect` order, as the server sent it (never rebuilt or edited), or null. */
export function redirectUrlOf(order: Pick<OrderOut, 'payment_instructions'> | null | undefined): string | null {
  const pi = order?.payment_instructions;
  if (!pi || pi.kind !== 'redirect') return null;
  const url = typeof pi.redirect_url === 'string' ? pi.redirect_url.trim() : '';
  return /^https:\/\//i.test(url) ? url : null;
}

/** The server's methods this device can complete, in the server's order (spec, "Payment methods"). */
export function offeredMethods(providers: ProviderOut[], device: DeviceKind): ProviderOut[] {
  return providers.filter((p) => completesMethod(p, device));
}

/** The copy key under `checkout` for the line shown in place of the Buy button when no method fits this device. */
export function noMethodLineKey(device: DeviceKind): 'useMiniProgram' | 'useDesktop' | 'methodUnavailable' {
  if (device === 'mobile' || device === 'wechat') return 'useMiniProgram';
  if (device === 'telegram') return 'useDesktop';
  return 'methodUnavailable';
}

// ── Plans ─────────────────────────────────────────────────────────────────────────────────────

/** The plans in the server's order. `packFirst` (a not-enough-credits entry) moves the packs to the front, stably. */
export function orderPlans(plans: PlanOut[], packFirst: boolean): PlanOut[] {
  if (!packFirst) return plans;
  return [...plans.filter((p) => p.kind === 'pack'), ...plans.filter((p) => p.kind !== 'pack')];
}

/** The list price is shown struck through only when it is above the price. Two-decimal strings: no arithmetic on them. */
export function showsListPrice(plan: Pick<PlanOut, 'price' | 'list_price'>): boolean {
  return Number(plan.list_price) > Number(plan.price);
}

/** `period_end` already past (grace time, or the period is over and the renewal awaited): print no date. */
export function subscriptionEndShown(sub: SubscriptionOut | null, now: number): Date | null {
  if (!sub || sub.period_over) return null;
  const end = parseUtc(sub.period_end);
  return end && end.getTime() > now ? end : null;
}

// ── Errors of creating an order → the copy key under `checkout` / `plans` ─────────────────────

export type OrderErrorKind =
  | 'planUnavailable'
  | 'methodUnavailable'
  | 'nextPeriodPaid'
  | 'channelDown'
  | 'networkError'
  | 'generic';

export function orderErrorKind(res: { status?: number; errorCode?: string }): OrderErrorKind {
  switch (res.errorCode) {
    case 'PLAN_NOT_AVAILABLE':
      return 'planUnavailable';
    case 'PROVIDER_NOT_AVAILABLE':
      return 'methodUnavailable';
    case 'NEXT_PERIOD_ALREADY_ORDERED':
      return 'nextPeriodPaid';
    case 'PAYMENT_CHANNEL_UNAVAILABLE':
      return 'channelDown';
    case 'NETWORK_ERROR':
      return 'networkError';
    default:
      // A switched-off method answers 404 or a refusal while the screen is open: say the channel is down.
      return res.status === 404 ? 'channelDown' : 'generic';
  }
}

// ── Display helpers ───────────────────────────────────────────────────────────────────────────

/** An amount as the server gave it (a two-decimal string), with its currency. The app does no arithmetic on it. */
export function formatMoney(amount: string | null | undefined, currency: string | null | undefined, locale: string): string {
  if (amount == null || amount === '') return '';
  const code = currency || '';
  try {
    if (code) return new Intl.NumberFormat(locale, { style: 'currency', currency: code }).format(Number(amount));
  } catch {
    /* an unknown currency code: fall through to the plain text */
  }
  return code ? `${amount} ${code}` : amount;
}

export function formatDate(date: Date | null, locale: string): string {
  if (!date) return '';
  try {
    return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}
