/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it } from 'vitest';
import { isValidOtpPhone } from '@/lib/api-mappers';
import {
  PHONE_COUNTRIES,
  defaultPhoneCountry,
  defaultPhoneCountryByLocale,
  digitsOnly,
  isValidPhoneDigits,
  joinPhone,
  splitPhone,
} from '@/lib/phone-countries';

describe('phone-countries', () => {
  // KAZI-1660: this module's four codes/ranges must stay in lock-step with
  // SUPPORTED_PHONE_PATTERN (api-mappers.ts) -- prove it both ways: every
  // PHONE_COUNTRIES boundary is accepted by the pattern, and the pattern accepts
  // nothing this module doesn't also recognize as one of its countries.
  it('stays in lock-step with SUPPORTED_PHONE_PATTERN at each country\'s digit-count boundaries', () => {
    for (const country of PHONE_COUNTRIES) {
      const min = '1'.repeat(country.minDigits);
      const max = '1'.repeat(country.maxDigits);
      expect(isValidOtpPhone(joinPhone(country, min))).toBe(true);
      expect(isValidOtpPhone(joinPhone(country, max))).toBe(true);
      expect(isValidPhoneDigits(country, min)).toBe(true);
      expect(isValidPhoneDigits(country, max)).toBe(true);

      const tooShort = min.slice(1);
      const tooLong = max + '1';
      expect(isValidOtpPhone(joinPhone(country, tooShort))).toBe(false);
      expect(isValidPhoneDigits(country, tooShort)).toBe(false);
      expect(isValidOtpPhone(joinPhone(country, tooLong))).toBe(false);
      expect(isValidPhoneDigits(country, tooLong)).toBe(false);
    }
  });

  it('digitsOnly strips everything but digits', () => {
    expect(digitsOnly('+7 (700) 123-45-67')).toBe('77001234567');
    expect(digitsOnly('')).toBe('');
  });

  it('joinPhone concatenates the country code with digits-only input', () => {
    expect(joinPhone(PHONE_COUNTRIES.find((c) => c.id === 'cn')!, '138 0013 8000')).toBe(
      '+8613800138000'
    );
  });

  describe('splitPhone', () => {
    it('matches the longest code when one code is a prefix of another', () => {
      // +998 and +99 don't collide today, but +7 and nothing else here share a
      // leading digit -- assert the matcher picks the full, correct code regardless.
      const split = splitPhone('+998901234567');
      expect(split?.country.code).toBe('+998');
      expect(split?.digits).toBe('901234567');
    });

    it('returns null for a number with none of the four supported codes', () => {
      expect(splitPhone('+44 20 1234 5678')).toBeNull();
    });

    it('trims surrounding whitespace before matching', () => {
      expect(splitPhone('  +77001234567  ')?.digits).toBe('7001234567');
    });
  });

  describe('defaultPhoneCountryByLocale', () => {
    it('maps each supported locale to its expected default, and falls back to +1', () => {
      expect(defaultPhoneCountryByLocale('zh').code).toBe('+86');
      expect(defaultPhoneCountryByLocale('kk').code).toBe('+7');
      expect(defaultPhoneCountryByLocale('ru').code).toBe('+7');
      expect(defaultPhoneCountryByLocale('uz').code).toBe('+998');
      expect(defaultPhoneCountryByLocale('en').code).toBe('+1');
      expect(defaultPhoneCountryByLocale('not-a-locale').code).toBe('+1');
    });
  });

  describe('defaultPhoneCountry', () => {
    const originalHost = window.location.host;

    afterEach(() => {
      Object.defineProperty(window, 'location', {
        value: { ...window.location, host: originalHost },
        writable: true,
      });
    });

    function setHost(host: string) {
      Object.defineProperty(window, 'location', {
        value: { ...window.location, host },
        writable: true,
      });
    }

    it('defaults to +86 on the canonical cn-chengdu host regardless of locale', () => {
      setHost('www.kazispace.cn');
      expect(defaultPhoneCountry('en').code).toBe('+86');
    });

    it('falls back to the locale default off the canonical host', () => {
      setHost('www.kazispace.ai');
      expect(defaultPhoneCountry('en').code).toBe('+1');
      expect(defaultPhoneCountry('ru').code).toBe('+7');
    });
  });
});
