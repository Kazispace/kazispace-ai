'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { isValidOtpPhone } from '@/lib/api-mappers';
import { confirmWechatBindPhone, requestWechatBindPhoneOtp } from '@/lib/wechat';
import { PHONE_COUNTRIES, joinPhone } from '@/lib/phone-countries';
import { PhoneNumberField } from '@/components/auth/phone-number-field';
import type { OtpVerifyResponse } from '@/types';

// KAZI-1626 fixes this form to +86 (WeChat login only exists on cn-chengdu) — see the
// doc comment below. KAZI-1660 (issue 3): still worth the shared digits-only field.
const CN = PHONE_COUNTRIES.find((c) => c.id === 'cn')!;

interface WechatBindPhoneFormProps {
  /** From `exchange`'s `bind_required` response — a new WeChat identity, scoped to one phone bind. */
  bindCredential: string;
  onSuccess: (session: OtpVerifyResponse) => void;
  onBack: () => void;
}

/**
 * KAZI-1626: the phone-OTP step a never-seen-before WeChat identity must pass before it gets a
 * real login (§7.1 item 3, "绑定前不发正式登录态"). WeChat login only exists on cn-chengdu, so
 * only a `+86` number can ever be accepted here — the backend enforces this too
 * (`REGION_MISMATCH`), this is just the fast client-side message.
 */
export function WechatBindPhoneForm({ bindCredential, onSuccess, onBack }: WechatBindPhoneFormProps) {
  const t = useTranslations('login');
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [otp, setOtp] = useState('');
  const [otpRequestId, setOtpRequestId] = useState<string | number | undefined>();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const normalizedPhone = joinPhone(CN, phoneDigits);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidOtpPhone(normalizedPhone) || !normalizedPhone.startsWith('+86')) {
      setError(t('wechat.phoneMustBeCn'));
      return;
    }
    setIsLoading(true);
    setError('');
    try {
      const result = await requestWechatBindPhoneOtp({ bind_credential: bindCredential, phone: normalizedPhone });
      if (result.success && result.data) {
        setOtpRequestId(result.data.otp_request_id);
        setStep('otp');
      } else {
        setError(
          result.errorCode === 'INVALID_BIND_CREDENTIAL'
            ? t('wechat.bindExpired')
            : result.errorCode === 'REGION_MISMATCH'
              ? t('wechat.phoneMustBeCn')
              : result.error || t('sendCodeFailed')
        );
      }
    } catch {
      setError(t('networkError'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otp.length !== 6) return;
    setIsLoading(true);
    setError('');
    try {
      const result = await confirmWechatBindPhone({
        bind_credential: bindCredential,
        phone: normalizedPhone,
        otp_code: otp,
        otp_request_id: otpRequestId,
      });
      if (result.success && result.data) {
        onSuccess(result.data);
      } else {
        setError(
          result.errorCode === 'IDENTITY_ALREADY_EXISTS'
            ? t('wechat.identityAlreadyExists')
            : result.errorCode === 'INVALID_BIND_CREDENTIAL'
              ? t('wechat.bindExpired')
              : result.error || t('invalidCode')
        );
      }
    } catch {
      setError(t('networkError'));
    } finally {
      setIsLoading(false);
    }
  };

  if (step === 'otp') {
    return (
      <form onSubmit={handleConfirm} className="space-y-4">
        <div>
          <label className="text-sm font-medium text-text mb-1 block">{t('otpLabel')}</label>
          <Input
            type="text"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder={t('otpPlaceholder')}
            className="w-full text-center text-2xl tracking-widest"
          />
        </div>
        {error && <p className="text-red-500 text-sm">{error}</p>}
        <Button type="submit" className="w-full" disabled={isLoading}>
          {isLoading ? t('verifying') : t('verify')}
        </Button>
        <button
          type="button"
          onClick={() => {
            setOtp('');
            setStep('phone');
          }}
          className="w-full text-sm text-workspace-secondary hover:text-primary"
        >
          {t('back')}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={handleSendOtp} className="space-y-4">
      <p className="text-sm text-workspace-secondary">{t('wechat.bindIntro')}</p>
      <div>
        <PhoneNumberField
          country={CN}
          digits={phoneDigits}
          onDigitsChange={setPhoneDigits}
          disabled={isLoading}
        />
      </div>
      {error && <p className="text-red-500 text-sm">{error}</p>}
      <Button type="submit" className="w-full" disabled={isLoading}>
        {isLoading ? t('sending') : t('sendCode')}
      </Button>
      <button type="button" onClick={onBack} className="w-full text-sm text-workspace-secondary hover:text-primary">
        {t('back')}
      </button>
    </form>
  );
}
