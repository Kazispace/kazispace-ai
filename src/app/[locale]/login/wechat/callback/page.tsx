'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { WechatBindPhoneForm } from '@/components/auth/wechat-bind-phone-form';
import { getMe } from '@/lib/api-client';
import {
  clearPendingWechatLogin,
  exchangeWechatCode,
  getPendingWechatLogin,
} from '@/lib/wechat';
import { wechatRetryHref } from '@/lib/login-mode';
import { topLevelHref } from '@/lib/top-level-nav';
import {
  readLanguagePreference,
  resolvePostLoginLocale,
  switchLocalePath,
  syncProfileLanguageCookie,
} from '@/lib/locale';
import { syncMasterSession } from '@/lib/master-session';
import { useAuthStore } from '@/lib/store';
import type { OtpVerifyResponse } from '@/types';

interface WechatCallbackPageProps {
  params: { locale: string };
}

type Stage = 'exchanging' | 'bind' | 'entering' | 'error';

/**
 * KAZI-1626 (§7.1 item 2): `redirect_uri` for WeChat's QR widget — never a WeChat redirect
 * target itself (WeChat never calls this backend; only this page's own browser tab does, after
 * the widget's top-level navigation per `self_redirect: false` in {@link WechatQrPanel}).
 */
export default function WechatCallbackPage({ params }: WechatCallbackPageProps) {
  const { locale } = params;
  const t = useTranslations('login');
  const router = useRouter();
  const [stage, setStage] = useState<Stage>('exchanging');
  const [bindCredential, setBindCredential] = useState('');
  const [error, setError] = useState('');
  // Captured once from the pending blob before it is cleared — the bind-phone step and
  // the way back to the QR code still need it after `exchange`.
  const [redirectAfterLogin, setRedirectAfterLogin] = useState<string | null>(null);

  const completeLogin = useCallback(
    async (session: OtpVerifyResponse, redirect: string | null) => {
      setStage('entering');
      const me = await getMe();
      const user = me.success && me.data ? me.data : session.user;
      useAuthStore.getState().login(session.token, user);
      void syncMasterSession();
      const targetLocale = resolvePostLoginLocale({
        languagePreference: user.primaryLocale,
        phone: user.phone ?? '',
      });
      syncProfileLanguageCookie(readLanguagePreference(user.primaryLocale) ?? targetLocale);
      const destination =
        redirect && redirect.startsWith('/')
          ? switchLocalePath(redirect, targetLocale)
          : topLevelHref(targetLocale, 'exam');
      router.replace(destination);
    },
    [router]
  );

  // Guards against React Strict Mode / dev double-invocation re-running the exchange.
  // No `cancelled`/cleanup flag alongside it: Strict Mode's mount→cleanup→mount would set
  // such a flag from the *first* run's cleanup, which then makes every `if (cancelled)`
  // check in that first run's own (still in flight) body true -- the real result of the
  // one `exchange` call that actually fires would then never be shown (R2-1). React 18
  // does not warn on a `setState` after unmount, so there is nothing that flag protects.
  const ranRef = useRef(false);

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;

    async function run() {
      const search = new URLSearchParams(window.location.search);
      const code = search.get('code');
      const urlState = search.get('state');
      const pending = getPendingWechatLogin();
      // This tab's own value, so it is good even when the attempt itself is not.
      setRedirectAfterLogin(pending?.redirect ?? null);

      // The pending blob is this tab's own — a different tab, a reload that lost
      // sessionStorage, or a replayed URL all land here with nothing to match against.
      if (!code || !urlState || !pending || pending.state !== urlState) {
        clearPendingWechatLogin();
        setError(t('wechat.callbackInvalid'));
        setStage('error');
        window.history.replaceState(null, '', window.location.pathname);
        return;
      }

      const result = await exchangeWechatCode({ code, state: urlState, verifier: pending.verifier });
      // WeChat's `code` is one-time-use either way, so a retry always has to go back and
      // scan again, which runs `start` again and overwrites this blob with a new `state` —
      // keeping the old one around on failure would not make any retry work. Clear it here
      // unconditionally rather than leaving a stale, now-useless verifier in sessionStorage.
      clearPendingWechatLogin();

      if (!result.success || !result.data) {
        setError(
          result.errorCode === 'INVALID_STATE' || result.errorCode === 'VERIFIER_MISMATCH'
            ? t('wechat.callbackInvalid')
            : result.errorCode === 'WECHAT_EXCHANGE_FAILED'
              ? t('wechat.exchangeFailed')
              : result.error || t('wechat.exchangeFailed')
        );
        setStage('error');
        window.history.replaceState(null, '', window.location.pathname);
        return;
      }

      if (result.data.status === 'bind_required') {
        setBindCredential(result.data.bind_credential);
        setStage('bind');
        return;
      }

      await completeLogin(result.data, pending.redirect);
    }

    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <Card className="w-full max-w-md bg-white/95 backdrop-blur">
        <CardHeader className="text-center pb-2">
          <h1 className="text-xl font-semibold leading-none tracking-tight">{t('wechat.loginWithWechat')}</h1>
        </CardHeader>
        <CardContent>
          {(stage === 'exchanging' || stage === 'entering') && (
            <div className="flex flex-col items-center gap-3 py-8" aria-live="polite">
              <div className="w-8 h-8 border-2 border-gray-200 border-t-primary rounded-full animate-spin" />
              <p className="text-sm text-workspace-secondary" data-testid="login-entering">
                {stage === 'entering' ? t('entering') : t('verifying')}
              </p>
            </div>
          )}
          {stage === 'bind' && (
            <WechatBindPhoneForm
              bindCredential={bindCredential}
              onSuccess={(session) => void completeLogin(session, redirectAfterLogin)}
              onBack={() => router.replace(wechatRetryHref(locale, redirectAfterLogin))}
            />
          )}
          {stage === 'error' && (
            <div className="space-y-4">
              <p className="text-red-500 text-sm text-center">{error}</p>
              <button
                type="button"
                onClick={() => router.replace(wechatRetryHref(locale, redirectAfterLogin))}
                className="w-full text-sm text-primary hover:underline"
              >
                {t('back')}
              </button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
