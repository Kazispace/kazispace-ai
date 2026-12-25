'use client';

import { QrCode, Smartphone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { WechatIcon } from '@/components/icons/wechat-icon';

interface LoginMethodCornerProps {
  /** The step on screen now; the corner always shows the *other* way to sign in. */
  showing: 'phone' | 'wechat';
  /** While a code is being requested: its answer moves the card to the code step. */
  disabled?: boolean;
  onSwitch: () => void;
  /** Hover, focus or touch while the corner leads to the QR step (KAZI-1672: `start` waits for it). */
  onWechatIntent: () => void;
}

/**
 * The folded corner at the sign-in card's top right (kazispace-ui Sign-in 0.14): a QR code that
 * turns the card to WeChat sign-in, and a phone that turns it back. One button for both, so
 * keyboard focus stays on it across the switch. Its parent card must be `relative`.
 */
export function LoginMethodCorner({ showing, disabled, onSwitch, onWechatIntent }: LoginMethodCornerProps) {
  const t = useTranslations('login');
  const toWechat = showing === 'phone';
  const label = toWechat ? t('wechat.scanToLogin') : t('wechat.usePhone');
  const Icon = toWechat ? QrCode : Smartphone;
  const onIntent = toWechat ? onWechatIntent : undefined;

  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onSwitch}
      onMouseEnter={onIntent}
      onFocus={onIntent}
      onTouchStart={onIntent}
      className="group absolute right-0 top-0 flex items-start rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed"
      data-testid="login-method-corner"
    >
      {/* No room beside the logo on a phone: the icon alone there. */}
      <span className="mr-1 mt-3 hidden items-center gap-1 text-xs text-workspace-secondary group-hover:text-primary sm:flex">
        {toWechat && <WechatIcon className="h-4 w-4 text-[#07C160]" />}
        {label}
      </span>
      <span className="relative block h-[72px] w-[72px] overflow-hidden rounded-tr-lg" aria-hidden="true">
        <span className="absolute inset-0 bg-primary transition-colors [clip-path:polygon(0_0,100%_0,100%_100%)] group-hover:bg-primary-dark" />
        <Icon className="absolute right-2 top-2 h-6 w-6 text-white" />
        {/* The shadow the fold throws on the card. */}
        <span className="absolute inset-0 bg-gradient-to-tr from-transparent from-40% to-black/20 to-50% [clip-path:polygon(0_0,100%_100%,0_100%)]" />
      </span>
    </button>
  );
}
