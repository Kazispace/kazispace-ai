'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  prewarmWechatQr,
  resetWechatPrewarm,
  setPendingWechatLogin,
  WECHAT_CALLBACK_HOST,
} from '@/lib/wechat';

const QR_CONTAINER_ID = 'kazi-wechat-qr';

interface WechatQrPanelProps {
  locale: string;
  /** The `?redirect=` the user had on `/login`, carried through the WeChat round trip. */
  redirectAfterLogin: string | null;
  onBack: () => void;
}

/**
 * KAZI-1626: the WeChat QR step on the sign-in screen. Reuses the prewarmed `start` + script
 * load `prewarmWechatQr` kicked off as soon as the WeChat entry appeared (KAZI-1660 issue 4;
 * see its comment in wechat.ts) — on mount this is normally already settled, so the QR paints
 * immediately instead of waiting on two sequential network calls behind this click. Stashes
 * `{state, verifier, redirect}` for the callback page (`/login/wechat/callback`), then hands
 * the rest to WeChat's own widget — it renders the QR, polls scan status, and once confirmed in
 * the WeChat app, **navigates the top-level page itself** to `redirect_uri?code=...&state=...`
 * (`self_redirect: false`). Nothing here polls anything.
 */
export function WechatQrPanel({ locale, redirectAfterLogin, onBack }: WechatQrPanelProps) {
  const t = useTranslations('login');
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function render() {
      setError('');
      const result = await prewarmWechatQr();
      if (cancelled) return;
      if (!result.success) {
        // This attempt is unusable (start failed, or the script never loaded) -- drop the
        // cache so the next prewarm (another mount of this panel, or a fresh page load) tries
        // again instead of replaying the same failure forever.
        resetWechatPrewarm();
        setError(
          result.errorCode === 'WECHAT_NOT_CONFIGURED'
            ? t('wechat.notConfigured')
            : t('wechat.startFailed')
        );
        return;
      }

      const { state, appid, verifier } = result;
      setPendingWechatLogin({ state, verifier, redirect: redirectAfterLogin });

      if (!containerRef.current || !window.WxLogin) return;

      // Hardcoded to the registered callback domain (R1-1) — never the page's own origin,
      // which this component only renders on in the first place (see
      // useWechatLoginAvailable's gating), but must not silently depend on if that ever
      // changes: WeChat only ever redirects back to this exact host.
      const redirectUri = `https://${WECHAT_CALLBACK_HOST}/${locale}/login/wechat/callback`;
      containerRef.current.innerHTML = '';
      // eslint-disable-next-line no-new
      new window.WxLogin({
        id: QR_CONTAINER_ID,
        appid,
        scope: 'snsapi_login',
        redirect_uri: encodeURIComponent(redirectUri),
        state,
        self_redirect: false,
        href: '',
      });
    }

    void render();
    return () => {
      cancelled = true;
    };
  }, [locale, redirectAfterLogin, t]);

  return (
    <div className="space-y-4">
      <div
        id={QR_CONTAINER_ID}
        ref={containerRef}
        className="flex min-h-[280px] items-center justify-center"
        data-testid="wechat-qr-container"
      />
      {error && <p className="text-red-500 text-sm text-center">{error}</p>}
      <p className="text-center text-sm text-workspace-secondary">{t('wechat.scanHint')}</p>
      <button
        type="button"
        onClick={onBack}
        className="w-full text-sm text-workspace-secondary hover:text-primary"
      >
        {t('back')}
      </button>
    </div>
  );
}
