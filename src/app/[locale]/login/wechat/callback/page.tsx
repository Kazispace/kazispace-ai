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
  // Captured once from the pending blob before it is cleared — the bind-phone step still
  // needs it after `exchange`'s own response has nothing to say about it.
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

  // Guards against React Strict Mode / dev double-invocation re-running the exchange: the
  // backend would lock-reject the second call as INVALID_STATE anyway (harmless), but this
  // keeps local dev from showing a spurious failure for what was actually a success.
  const ranRef = useRef(false);

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;
    let cancelled = false;

    async function run() {
      const search = new URLSearchParams(window.location.search);
      const code = search.get('code');
      const urlState = search.get('state');
      const pending = getPendingWechatLogin();

      // The pending blob is this tab's own — a different tab, a reload that lost
      // sessionStorage, or a replayed URL all land here with nothing to match against.
      if (!code || !urlState || !pending || pending.state !== urlState) {
        if (!cancelled) {
          setError(t('wechat.callbackInvalid'));
          setStage('error');
          window.history.replaceState(null, '', window.location.pathname);
        }
        return;
      }

      setRedirectAfterLogin(pending.redirect);
      const result = await exchangeWechatCode({ code, state: urlState, verifier: pending.verifier });
      if (cancelled) return;

      if (!result.success || !result.data) {
        // Do NOT clear the pending blob here: the backend intentionally does not consume
        // `state` on a verifier mismatch or a transient failure, so a legitimate retry
        // (going back and scanning again with the same pending attempt) must still work.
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

      // Only clear on confirmed success — this attempt is now spent either way.
      clearPendingWechatLogin();

      if (result.data.status === 'bind_required') {
        setBindCredential(result.data.bind_credential);
        setStage('bind');
        return;
      }

      await completeLogin(result.data, pending.redirect);
    }

    void run();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <Card className="w-full max-w-md bg-white/95 backdrop-blur">
        <CardHeader className="text-center pb-2">
          <h1 className="text-xl font-semibold leading-none tracking-tight">{t('title')}</h1>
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
              onBack={() => router.replace(`/${locale}/login`)}
            />
          )}
          {stage === 'error' && (
            <div className="space-y-4">
              <p className="text-red-500 text-sm text-center">{error}</p>
              <button
                type="button"
                onClick={() => router.replace(`/${locale}/login`)}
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
