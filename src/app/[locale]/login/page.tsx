"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { LoginIntro } from "@/components/home/login-intro";
import { requestOtp, verifyOtp, getMe } from "@/lib/api-client";
import { isValidOtpPhone } from "@/lib/api-mappers";
import { topLevelHref } from "@/lib/top-level-nav";
import type { OtpAttempt } from "@/lib/region";
import { getPendingOtpPhone, setPendingOtpPhone } from "@/lib/auth";
import {
  defaultPhoneCountry,
  defaultPhoneCountryByLocale,
  joinPhone,
  splitPhone,
  type PhoneCountry,
} from "@/lib/phone-countries";
import { PhoneNumberField } from "@/components/auth/phone-number-field";
import {
  resolvePostLoginLocale,
  switchLocalePath,
  syncProfileLanguageCookie,
  readLanguagePreference,
} from "@/lib/locale";
import { syncMasterSession } from "@/lib/master-session";
import { loginModeFromSearchParams } from "@/lib/login-mode";
import { useAuthStore } from "@/lib/store";
import { useWechatLoginAvailable } from "@/hooks/use-wechat-login-available";
import { useHasFinePointer } from "@/hooks/use-has-fine-pointer";
import { WechatIcon } from "@/components/icons/wechat-icon";
import { WechatQrPanel } from "@/components/auth/wechat-qr-panel";
import { loadWxLoginScript, prewarmWechatQr } from "@/lib/wechat";

interface LoginPageProps {
  params: { locale: string };
  /** Read on the server so the first paint already has the right title (mode=signup → 注册). */
  searchParams?: { mode?: string | string[] };
}

/**
 * KAZI-1672: how long the login screen waits on `authReady` before showing the phone form
 * regardless. `Providers`' session-resume `getMe()` call can retry with up to 20s timeouts
 * and 1.5s/4s backoff (`ME_RETRY_DELAYS_MS`, `AUTH_TIMEOUT_MS`) — exactly right for a page
 * that must *know* whether content is protected, but this screen has a free fallback (the
 * form) and nothing to protect, so it must never ride that budget. Short enough that a
 * genuinely slow resume never reads as "stuck"; long enough that a normal, fast resume
 * (almost always <300ms) still swaps straight to "entering" without the form flashing first.
 * A resume that finishes after the grace expires still redirects — this only changes what
 * renders while it is in flight, not the resume logic itself (see the effect below).
 */
const AUTH_RESUME_GRACE_MS = 900;

export default function LoginPage({ params: _params, searchParams }: LoginPageProps) {
  const t = useTranslations("login");
  const router = useRouter();

  const [step, setStep] = useState<"phone" | "otp" | "wechat">("phone");
  // KAZI-1672 (issue 3): country + plain digits, not one field the visitor had to type a "+"
  // and country code into by hand. `defaultPhoneCountryByLocale` only (not the host-aware
  // `defaultPhoneCountry`) so the initial render matches server and client — see its comment.
  const [phoneCountry, setPhoneCountry] = useState<PhoneCountry>(() =>
    defaultPhoneCountryByLocale(_params.locale)
  );
  const [phoneDigits, setPhoneDigits] = useState("");
  const [otp, setOtp] = useState("");
  const [otpAttempt, setOtpAttempt] = useState<OtpAttempt | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  // Which button opened the screen (kazispace-ui Homepage 0.4): "Sign up" passes mode=signup.
  // Same steps either way; only the title and the switch line differ.
  const [mode, setMode] = useState(() => loginModeFromSearchParams(searchParams));
  // True from the moment the code is accepted until this page is left (Homepage 0.4.1).
  const [entering, setEntering] = useState(false);
  const authReady = useAuthStore((s) => s.authReady);
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const user = useAuthStore((s) => s.user);
  // KAZI-1672: false until AUTH_RESUME_GRACE_MS after mount (see its own comment).
  const [resumeGraceExpired, setResumeGraceExpired] = useState(false);
  const resuming = (!authReady && !resumeGraceExpired) || Boolean(isLoggedIn && user) || entering;
  // KAZI-1626: null (unknown) renders the same as false — the button never flashes in then out.
  const wechatAvailable = useWechatLoginAvailable();
  const hasFinePointer = useHasFinePointer();

  useEffect(() => {
    const timer = setTimeout(() => setResumeGraceExpired(true), AUTH_RESUME_GRACE_MS);
    return () => clearTimeout(timer);
  }, []);

  // KAZI-1672 (issue 4): load WeChat's QR widget script as soon as the entry is known to exist,
  // well before any click — it's a static asset, not a call to the backend, so there is no cost
  // to loading it eagerly on every view that shows this entry. The `start` call is a write on
  // the mainland China service every time it runs (KAZI-1635, its rate limit/cleanup, is still
  // To Do), so it waits for an intent signal instead -- see onWechatEntryIntent below, wired to
  // the button's hover/focus/touchstart. Harmless to call again if this effect re-runs (e.g.
  // StrictMode double-invoke): loadWxLoginScript() is a no-op once already loading/loaded.
  useEffect(() => {
    if (wechatAvailable) {
      void loadWxLoginScript();
    }
  }, [wechatAvailable]);

  // Fired on hover, focus or touchstart on the WeChat entry (not merely it being visible) --
  // see the effect above for why `start` waits for this. WechatQrPanel calls prewarmWechatQr()
  // itself too on mount, as the final consumer, so a click with no prior intent signal (e.g. a
  // screen reader that never fires these events) still works, just without the head start.
  const onWechatEntryIntent = () => {
    void prewarmWechatQr();
  };

  // KAZI-1672 (issue 4, R2): on the mainland China host, open straight on the QR step --
  // no click into a "Log in with WeChat" button first. `wechatAvailable` is the earliest
  // point this can fire without risking a flash the other way (false→true), and firing it
  // only once (the ref) means it never fights a choice the visitor already made: typing a
  // phone number (`phoneDigits` not empty -- covers a restored pending phone too, since that
  // restore effect runs first) counts as having chosen phone login already, and clicking
  // "back" out of the QR step afterward must stick, not bounce them back into it.
  //
  // #374 review follow-up: gated on `hasFinePointer` -- a touch-only visitor can't scan a
  // code shown on the same screen it's displayed on, so auto-opening it there was pure cost
  // (an extra `/auth/wechat/start` write on every such view, for a step they'd always have
  // to back out of) with no upside. Touch-only visitors keep the pre-R2 behavior: the
  // WeChat entry button, intent-gated as before. This also cuts most of the added backend
  // write volume R1-2 flagged, since touch devices are a large share of this traffic.
  const autoAdvancedToWechatRef = useRef(false);
  useEffect(() => {
    if (autoAdvancedToWechatRef.current) return;
    if (!wechatAvailable || !hasFinePointer) return;
    autoAdvancedToWechatRef.current = true;
    if (step === "phone" && phoneDigits === "") {
      setStep("wechat");
    }
  }, [wechatAvailable, hasFinePointer, step, phoneDigits]);

  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    if (search.get("expired") === "1") {
      setSessionExpired(true);
    }
    // KAZI-1672: a mid-attempt phone left over from this same tab (e.g. after a
    // session-expired redirect) is restored and split back into country + digits. No phone
    // is ever remembered beyond this one unfinished attempt -- see KAZI-1672's decision note
    // on why a persistent, cross-visit remembered phone was dropped (shared-device disclosure).
    // R1-3 (PR #374 review): a browser that visited while the dropped feature was still
    // live may still be holding this key in plaintext -- that's the exact shared-device
    // exposure the reversal was for. It's already never read for a prefill; this clears it
    // outright so it doesn't keep sitting there. Safe to remove once no build has written
    // this key in a while.
    try {
      window.localStorage.removeItem("kazi_remembered_phone");
    } catch {
      // Storage access can throw (private browsing, disabled storage) -- nothing to clean up then.
    }

    const restoredPhone = getPendingOtpPhone();
    const split = restoredPhone ? splitPhone(restoredPhone) : null;
    if (split) {
      setPhoneCountry(split.country);
      setPhoneDigits(split.digits);
    } else {
      // Nothing to restore: now it is safe to apply the host-aware default (KAZI-1672 item
      // 3) — see defaultPhoneCountry's comment on why this can't be the initial useState.
      setPhoneCountry(defaultPhoneCountry(_params.locale));
    }
  }, [_params.locale]);

  useEffect(() => {
    if (!authReady || !isLoggedIn || !user) return;
    const search = new URLSearchParams(window.location.search);
    const redirect = search.get("redirect");
    const targetLocale = resolvePostLoginLocale({
      languagePreference: user.primaryLocale,
      phone: user.phone ?? "",
    });
    syncProfileLanguageCookie(
      readLanguagePreference(user.primaryLocale) ?? targetLocale
    );
    const destination =
      redirect && redirect.startsWith("/")
        ? switchLocalePath(redirect, targetLocale)
        : topLevelHref(targetLocale, "exam");
    router.replace(destination);
  }, [authReady, isLoggedIn, user, router]);

  const normalizedPhone = joinPhone(phoneCountry, phoneDigits);

  const switchMode = () => {
    const next = mode === "signup" ? "login" : "signup";
    setMode(next);
    // Keep the URL in step (redirect and other params stay) so a reload keeps the title.
    const url = new URL(window.location.href);
    if (next === "signup") url.searchParams.set("mode", "signup");
    else url.searchParams.delete("mode");
    window.history.replaceState(window.history.state, "", url.toString());
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!normalizedPhone) return;

    if (!isValidOtpPhone(normalizedPhone)) {
      setError(t("phoneInvalid"));
      return;
    }

    setIsLoading(true);
    setError("");
    try {
      const result = await requestOtp(normalizedPhone);
      if (result.success && result.attempt) {
        setPendingOtpPhone(normalizedPhone);
        setOtpAttempt(result.attempt);
        setStep("otp");
      } else if (result.success) {
        setError(t("otpRegionHostFailed"));
      } else {
        setError(
          result.errorCode === "NETWORK_ERROR"
            ? t("networkError")
            : result.error || t("sendCodeFailed")
        );
      }
    } catch {
      setError(t("networkError"));
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otp.length !== 6) return;

    setIsLoading(true);
    setError("");
    try {
      const result = await verifyOtp(normalizedPhone, otp, otpAttempt);
      if (result.success && result.data) {
        const { token, user: otpUser } = result.data;
        const search = new URLSearchParams(window.location.search);
        const redirect = search.get("redirect");
        // The session cookie is set inside verifyOtp, so the next page can start loading
        // (server render and scripts) while /me is still out (KAZI-1245 login speed-up).
        // Same rule as the navigation below, from the user verify returned: /me can only
        // refine the language, so the prefetched page is almost always the one opened.
        const likelyLocale = resolvePostLoginLocale({
          languagePreference: otpUser?.primaryLocale,
          phone: normalizedPhone,
        });
        router.prefetch(
          redirect && redirect.startsWith("/")
            ? switchLocalePath(redirect, likelyLocale)
            : topLevelHref(likelyLocale, "exam")
        );
        // The code is accepted: from here the card says the app is opening (Homepage 0.4.1).
        setEntering(true);
        // Region session already persisted inside verifyOtp (KAZI-533).
        const me = await getMe();
        const user = me.success && me.data ? me.data : otpUser;
        useAuthStore.getState().login(token, user);
        // The default chat session is needed only once a chat opens, which fetches it
        // itself if missing (ensureMasterSession): do not hold the sign-in screen for it.
        void syncMasterSession();

        const targetLocale = resolvePostLoginLocale({
          languagePreference: user.primaryLocale,
          phone: normalizedPhone,
        });
        syncProfileLanguageCookie(
          readLanguagePreference(user.primaryLocale) ?? targetLocale
        );
        const destination =
          redirect && redirect.startsWith("/")
            ? switchLocalePath(redirect, targetLocale)
            : topLevelHref(targetLocale, "exam");
        router.push(destination);
      } else {
        setError(
          result.errorCode === "NETWORK_ERROR"
            ? t("networkError")
            : result.error || t("invalidCode")
        );
      }
    } catch {
      // Never leave the card on "opening" after a failure: show the form and the error.
      setEntering(false);
      setError(t("networkError"));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    // KAZI-675: dead-centering (`items-center`) left ~250px of empty space
    // above and below the card on a typical mobile viewport height. Anchor
    // near the top on small screens instead; revert to centered from `sm:`
    // up, where a shorter/wider viewport doesn't exaggerate the gap.
    // KAZI-1562 (kazispace-ui Homepage 0.5, "Sign-in screen"): Radio's dark background (D48), and
    // from 1024px a left half that says what KaziSpace is before the form asks for anything.
    <div className="min-h-screen bg-gradient-to-b from-radio-bg-top to-radio-bg-bottom lg:grid lg:grid-cols-2">
      <LoginIntro />
      <div className="flex min-h-screen items-start justify-center p-4 pt-12 sm:items-center sm:pt-4">
      <Card className="w-full max-w-md bg-white/95 backdrop-blur">
        <CardHeader className="text-center pb-2">
          {/* Brand logo, stacked variant for the light card (kazispace-ui decisions D10). */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/kazispace-logo-stacked.png"
            alt="KaziSpace"
            width={80}
            height={96}
            className="mx-auto mb-2 h-24 w-auto"
          />
          <p className="text-sm text-workspace-secondary" data-testid="login-tagline">
            {t("tagline")}
          </p>
          {/* The page's only h1 (#346 R1): the screen's own title, not the intro's repeated hero line. */}
          <h1 className="text-xl font-semibold leading-none tracking-tight" data-testid="login-title">
            {mode === "signup" ? t("signUpTitle") : t("title")}
          </h1>
        </CardHeader>
        <CardContent>
          {sessionExpired && (
            <p className="mb-4 rounded-lg bg-orange-50 border border-orange-100 px-3 py-2 text-sm text-orange-900">
              {t("sessionExpiredContent")}
            </p>
          )}
          {resuming ? (
            <div className="flex flex-col items-center gap-3 py-8" aria-live="polite">
              <div className="w-8 h-8 border-2 border-gray-200 border-t-primary rounded-full animate-spin" />
              {/* Signed in, the app is opening: say so instead of a bare spinner. */}
              {entering || (isLoggedIn && user) ? (
                <p className="text-sm text-workspace-secondary" data-testid="login-entering">
                  {t("entering")}
                </p>
              ) : null}
            </div>
          ) : step === "phone" ? (
            <form onSubmit={handleSendOtp} className="space-y-4">
              <div>
                <PhoneNumberField
                  country={phoneCountry}
                  onCountryChange={setPhoneCountry}
                  digits={phoneDigits}
                  onDigitsChange={setPhoneDigits}
                  disabled={isLoading}
                />
                <p className="text-xs text-muted-foreground mt-1.5">{t("regionNotice")}</p>
              </div>
              {error && <p className="text-red-500 text-sm">{error}</p>}
              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading ? t("sending") : t("sendCode")}
              </Button>
              {wechatAvailable && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full gap-2 border-transparent bg-[#07C160] text-black hover:bg-[#06AD56] hover:text-black"
                  onClick={() => setStep("wechat")}
                  onMouseEnter={onWechatEntryIntent}
                  onFocus={onWechatEntryIntent}
                  onTouchStart={onWechatEntryIntent}
                  data-testid="login-wechat-entry"
                >
                  <WechatIcon className="h-5 w-5" />
                  {t("wechat.loginWithWechat")}
                </Button>
              )}
              <p className="text-center text-sm text-workspace-secondary" data-testid="login-switch">
                {mode === "signup" ? t("haveAccount") : t("noAccount")}{" "}
                <button type="button" onClick={switchMode} className="font-medium text-primary hover:underline">
                  {mode === "signup" ? t("switchToLogIn") : t("switchToSignUp")}
                </button>
              </p>
            </form>
          ) : step === "wechat" ? (
            <WechatQrPanel
              locale={_params.locale}
              redirectAfterLogin={
                typeof window !== "undefined"
                  ? new URLSearchParams(window.location.search).get("redirect")
                  : null
              }
              onBack={() => setStep("phone")}
            />
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div>
                <label className="text-sm font-medium text-text mb-1 block">
                  {t("otpLabel")}
                </label>
                <Input
                  type="text"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder={t("otpPlaceholder")}
                  className="w-full text-center text-2xl tracking-widest"
                />
              </div>
              {error && <p className="text-red-500 text-sm">{error}</p>}
              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading ? t("verifying") : t("verify")}
              </Button>
              <button
                type="button"
                onClick={() => {
                  setOtpAttempt(null);
                  setOtp("");
                  setStep("phone");
                }}
                className="w-full text-sm text-workspace-secondary hover:text-primary"
              >
                {t("back")}
              </button>
            </form>
          )}
        </CardContent>
      </Card>
      </div>
    </div>
  );
}
