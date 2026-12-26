/**
 * Credit history (KAZI-1768; kazispace-ui docs/patterns/credits.md; client API contract 2.21.0,
 * `GET /api/v1/billing/ledger`). Types of the response and the pure helpers the two pages use.
 */

export type LedgerEntryType =
  | 'subscription_credits'
  | 'purchase'
  | 'signup_gift'
  | 'bonus'
  | 'subscription_expired'
  | 'refund_taken_back'
  | 'adjustment';

export interface LedgerEntryOut {
  type: string;
  amount: number;
  balance_after: number;
  at: string;
  order_id?: string | null;
}

export interface LedgerUsageOut {
  feature: string;
  amount: number;
  count: number;
}

export interface LedgerDayOut {
  date: string;
  entries: LedgerEntryOut[];
  usage: LedgerUsageOut[];
}

export interface LedgerResponse {
  days: LedgerDayOut[];
  next_before: string | null;
  tz: string;
}

const ENTRY_TYPES: ReadonlySet<string> = new Set<LedgerEntryType>([
  'subscription_credits',
  'purchase',
  'signup_gift',
  'bonus',
  'subscription_expired',
  'refund_taken_back',
  'adjustment',
]);

/** The features with a label (`credits.feature.<id>`); anything else is shown as `other`. */
export const FEATURES: readonly string[] = [
  'chat_turn',
  'web_search',
  'file_parse',
  'job_analysis',
  'long_review',
  'assessment_report',
  'cv_builder_generate',
  'mock_interview_turn',
  'voice',
  'deep_research',
  'fun_listening_attempt',
  'audio_station',
];
const FEATURE_SET: ReadonlySet<string> = new Set(FEATURES);

/** `credits.entry.<type>`; a type this client does not know is an adjustment (never hidden). */
export function entryLabelKey(type: string): string {
  return `entry.${ENTRY_TYPES.has(type) ? type : 'adjustment'}`;
}

/**
 * `credits.feature.<feature>`, or `credits.feature.other`. On the China site `audio_station` is Buddy Dialogue
 * (kazispace-ui D71: no radio words there; the personal radio is not offered).
 */
export function featureLabelKey(feature: string, chinaSite = false): string {
  if (chinaSite && feature === 'audio_station') return 'feature.buddy';
  return `feature.${FEATURE_SET.has(feature) ? feature : 'other'}`;
}

/** The device's IANA time zone, or undefined when it gives none. */
export function deviceTimeZone(): string | undefined {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz || undefined;
  } catch {
    return undefined;
  }
}

/** Up to two decimals, no trailing zeros, in the locale's number format: 0.8, 500, 0.03. */
export function formatCredits(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(Math.abs(value));
}

/** With its sign: `+500`, `−0.8`, `0`. */
export function formatSignedCredits(value: number, locale: string): string {
  const body = formatCredits(value, locale);
  if (value > 0) return `+${body}`;
  if (value < 0) return `\u2212${body}`;
  return body;
}

/** `YYYY-MM-DD` of a date in a time zone. */
export function isoDateIn(when: Date, timeZone: string | undefined): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(when);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** The day before a `YYYY-MM-DD`. */
export function previousIsoDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export type DayHeading = { kind: 'today' } | { kind: 'yesterday' } | { kind: 'date'; text: string };

/**
 * The day header: Today, Yesterday, or the weekday and date in the locale (the year only when it is not the
 * current year). `today` is the user's date (`isoDateIn(new Date(), tz)`).
 */
export function dayHeading(iso: string, today: string, locale: string): DayHeading {
  if (iso === today) return { kind: 'today' };
  if (iso === previousIsoDate(today)) return { kind: 'yesterday' };
  const sameYear = iso.slice(0, 4) === today.slice(0, 4);
  const text = new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'long',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(new Date(`${iso}T12:00:00Z`));
  return { kind: 'date', text };
}

/** Hours and minutes of an entry, in the user's time zone. */
export function formatEntryTime(at: string, locale: string, timeZone: string | undefined): string {
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { timeZone, hour: '2-digit', minute: '2-digit' }).format(when);
}

/** A date in the user's locale (the end of a subscription period). */
export function formatDate(at: string, locale: string): string {
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', day: 'numeric' }).format(when);
}
