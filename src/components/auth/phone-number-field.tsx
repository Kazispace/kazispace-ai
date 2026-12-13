'use client';

import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { PHONE_COUNTRIES, digitsOnly, type PhoneCountry } from '@/lib/phone-countries';

interface PhoneNumberFieldProps {
  country: PhoneCountry;
  /** Omit to render the country as a fixed, non-interactive badge (WeChat bind-phone: always +86). */
  onCountryChange?: (country: PhoneCountry) => void;
  digits: string;
  onDigitsChange: (digits: string) => void;
  disabled?: boolean;
}

/**
 * KAZI-1672 (issue 3): a country-code selector next to a plain-digits field, instead of one
 * field the visitor had to type the whole `+<code><digits>` number into by hand. Shared by the
 * main login phone step (selectable, defaulted by host/locale — see `defaultPhoneCountry`) and
 * the WeChat bind-phone step (fixed to +86: that flow only ever accepts a mainland number, so
 * there is nothing to choose). `digits` is plain digits only; callers join it with `country`
 * via `joinPhone` before sending it anywhere.
 */
export function PhoneNumberField({
  country,
  onCountryChange,
  digits,
  onDigitsChange,
  disabled,
}: PhoneNumberFieldProps) {
  const t = useTranslations('login');

  return (
    <div>
      <label className="text-sm font-medium text-text mb-1 block">{t('phoneLabel')}</label>
      <div className="flex gap-2">
        {onCountryChange ? (
          <select
            aria-label={t('phoneCountryLabel')}
            data-testid="phone-country-select"
            value={country.code}
            disabled={disabled}
            onChange={(e) => {
              const next = PHONE_COUNTRIES.find((c) => c.code === e.target.value);
              if (next) onCountryChange(next);
            }}
            className={cn(
              'h-10 shrink-0 rounded-md border border-input bg-background px-2 text-sm',
              'ring-offset-background focus-visible:outline-none focus-visible:ring-2',
              'focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50'
            )}
          >
            {PHONE_COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {t(`phoneCountry.${c.id}`)} {c.code}
              </option>
            ))}
          </select>
        ) : (
          <span
            aria-label={t('phoneCountryLabel')}
            data-testid="phone-country-fixed"
            className="flex h-10 shrink-0 items-center rounded-md border border-input bg-muted px-3 text-sm text-workspace-secondary"
          >
            {t(`phoneCountry.${country.id}`)} {country.code}
          </span>
        )}
        <Input
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          value={digits}
          disabled={disabled}
          onChange={(e) => onDigitsChange(digitsOnly(e.target.value))}
          placeholder={country.digitsExample}
          className="flex-1"
          data-testid="phone-digits-input"
        />
      </div>
    </div>
  );
}
