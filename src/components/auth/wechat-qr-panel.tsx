'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  createWechatVerifier,
  setPendingWechatLogin,
  sha256Hex,
  startWechatLogin,
  WECHAT_CALLBACK_HOST,
} from '@/lib/wechat';

declare global {
  interface Window {
    WxLogin?: new (options: Record<string, unknown>) => void;
  }
}

const WX_LOGIN_SCRIPT_SRC = 'https://res.wx.qq.com/connect/zh_CN/htmledition/js/wxLogin.js';
const QR_CONTAINER_ID = 'kazi-wechat-qr';

let scriptLoadPromise: Promise<void> | null = null;

/** Loads WeChat Open Platform's own QR widget once; it renders and polls the QR itself. */
function loadWxLoginScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.WxLogin) return Promise.resolve();
  if (scriptLoadPromise) return scriptLoadPromise;
  scriptLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = WX_LOGIN_SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptLoadPromise = null;
      reject(new Error('Failed to load WeChat login script'));
    };
    document.head.appendChild(script);
  });
  return scriptLoadPromise;
}

interface WechatQrPanelProps {
  locale: string;
  /** The `?redirect=` the user had on `/login`, carried through the WeChat round trip. */
  redirectAfterLogin: string | null;
  onBack: () => void;
}

/**
 * KAZI-1626: the WeChat QR step on the sign-in screen. Generates the PKCE-style verifier,
 * calls `start`, stashes `{state, verifier, redirect}` for the callback page
 * (`/login/wechat/callback`), then hands the rest to WeChat's own widget — it renders the QR, polls
 * scan status, and once confirmed in the WeChat app, **navigates the top-level page itself**
 * to `redirect_uri?code=...&state=...` (`self_redirect: false`). Nothing here polls anything.
 */
export function WechatQrPanel({ locale, redirectAfterLogin, onBack }: WechatQrPanelProps) {
  const t = useTranslations('login');
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function render() {
      setError('');
      const verifier = createWechatVerifier();
      const verifierHash = await sha256Hex(verifier);
      const result = await startWechatLogin(verifierHash);
      if (cancelled) return;
      if (!result.success || !result.data) {
        setError(
          result.errorCode === 'WECHAT_NOT_CONFIGURED'
            ? t('wechat.notConfigured')
            : t('wechat.startFailed')
        );
        return;
      }

      const { state, appid } = result.data;
      setPendingWechatLogin({ state, verifier, redirect: redirectAfterLogin });

      try {
        await loadWxLoginScript();
      } catch {
        if (!cancelled) setError(t('wechat.startFailed'));
        return;
      }
      if (cancelled || !containerRef.current || !window.WxLogin) return;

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
