/**
 * KAZI-1672: the four country codes `SUPPORTED_PHONE_PATTERN` (api-mappers.ts) accepts, split
 * out of the one combined `+<code><digits>` string the OTP/login APIs still take. The phone
 * step used to make a visitor type the whole thing, `+` included — this is what lets the UI
 * offer a country selector next to a plain-digits field instead, with a sensible default,
 * while the wire format (and `SUPPORTED_PHONE_PATTERN` itself) is unchanged.
 *
 * Keep in lock-step with `SUPPORTED_PHONE_PATTERN` in `api-mappers.ts` — same four codes, same
 * digit-count ranges — rather than duplicating the regex here.
 */
import { CANONICAL_HOST } from './constants';
import type { SupportedLocale } from './constants';

export interface PhoneCountry {
  /** E.164 country calling code, `+` included. */
  readonly code: '+1' | '+7' | '+998' | '+86';
  /** Not shown to users; keys the i18n label (`login.phoneCountry.<id>`) and test ids. */
  readonly id: 'us' | 'kz' | 'uz' | 'cn';
  readonly minDigits: number;
  readonly maxDigits: number;
  /** Digits-only example for the plain-number field's placeholder — not translated: digits
   *  read the same in every locale, unlike the country names next to them. */
  readonly digitsExample: string;
}

/** Order matches the dropdown's intended order (was the old `phoneHint` copy's order too). */
export const PHONE_COUNTRIES: readonly PhoneCountry[] = [
  { code: '+1', id: 'us', minDigits: 10, maxDigits: 10, digitsExample: '2025550123' },
  { code: '+7', id: 'kz', minDigits: 8, maxDigits: 12, digitsExample: '7001234567' },
  { code: '+998', id: 'uz', minDigits: 8, maxDigits: 12, digitsExample: '901234567' },
  { code: '+86', id: 'cn', minDigits: 8, maxDigits: 12, digitsExample: '13800138000' },
];

const FALLBACK_COUNTRY = PHONE_COUNTRIES[0]; // +1

function findCountry(code: string): PhoneCountry | undefined {
  return PHONE_COUNTRIES.find((c) => c.code === code);
}

/** `zh` → mainland China; `kk`/`ru` → Kazakhstan; `uz` → Uzbekistan; `en` (and anything else) → `+1`. */
const LOCALE_DEFAULT_COUNTRY: Record<SupportedLocale, PhoneCountry['code']> = {
  zh: '+86',
  kk: '+7',
  ru: '+7',
  uz: '+998',
  en: '+1',
};

/**
 * Locale only — deterministic on the server and the client's first render, so this is what
 * the phone step's initial `useState` must use. Never host-aware (see `defaultPhoneCountry`
 * below for why that part has to wait for an effect).
 */
export function defaultPhoneCountryByLocale(locale: string): PhoneCountry {
  const byLocale = LOCALE_DEFAULT_COUNTRY[locale as SupportedLocale];
  return (byLocale && findCountry(byLocale)) || FALLBACK_COUNTRY;
}

/**
 * `+86` on the cn-chengdu host regardless of locale (KAZI-1672 item 3) — the same host check
 * Flow B's entry uses (`isWechatCallbackHost`), kept local here to avoid a dependency on the
 * WeChat module for something that has nothing to do with it. Elsewhere, by locale.
 *
 * Client-only by construction (reads `window.location`): call this from an effect, never from
 * a `useState` initializer — SSR has no `window`, so an initializer using this would default
 * one way on the server and (on this one host) another way on the client, a hydration
 * mismatch. `defaultPhoneCountryByLocale` above is what the initial render must use instead.
 */
export function defaultPhoneCountry(locale: string): PhoneCountry {
  if (typeof window !== 'undefined' && window.location.host === CANONICAL_HOST) {
    return findCountry('+86')!;
  }
  return defaultPhoneCountryByLocale(locale);
}

/** Strips everything but digits — what the plain-number field holds. */
export function digitsOnly(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function joinPhone(country: PhoneCountry, digits: string): string {
  return `${country.code}${digitsOnly(digits)}`;
}

/**
 * Splits a full `+<code><digits>` phone (API/storage shape) back into a country + plain
 * digits, for prefilling the split fields from a remembered or pending phone. None of the
 * four codes is a prefix of another today, so the longest-match tie-break below is only a
 * defensive guard against that changing, not something a current phone can hit. Returns
 * `null` (not a country + empty digits) when the phone matches none of the four — callers
 * should leave the digits field untouched rather than clobber it with something unparsable.
 */
export function splitPhone(fullPhone: string): { country: PhoneCountry; digits: string } | null {
  const trimmed = fullPhone.trim();
  let best: PhoneCountry | null = null;
  for (const country of PHONE_COUNTRIES) {
    if (trimmed.startsWith(country.code) && (!best || country.code.length > best.code.length)) {
      best = country;
    }
  }
  if (!best) return null;
  return { country: best, digits: trimmed.slice(best.code.length) };
}

export function isValidPhoneDigits(country: PhoneCountry, digits: string): boolean {
  const clean = digitsOnly(digits);
  return clean.length >= country.minDigits && clean.length <= country.maxDigits;
}
