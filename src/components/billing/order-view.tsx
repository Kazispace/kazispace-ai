"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BackLink } from "@/components/navigation/back-link";
import { QrCode } from "@/components/billing/qr-code";
import { planNameKey } from "@/components/billing/plan-name";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useOrder } from "@/hooks/use-order";
import { usePageRestored } from "@/hooks/use-page-restored";
import { getOrder } from "@/lib/api-client";
import { goToProviderPage } from "@/lib/billing/navigate";
import { useAccountSummary, usePlans } from "@/hooks/use-plans";
import {
  COUNTDOWN_ANNOUNCE_AT,
  RECEIVED_SLOW_AFTER_MS,
  formatCountdown,
  formatDate,
  formatMoney,
  parseUtc,
  redirectUrlOf,
  forgetRedirectOrder,
  isFinal,
  rememberRedirectOrder,
  secondsLeft,
} from "@/lib/billing/checkout";

export interface OrderViewProps {
  locale: string;
  orderId: string;
  /**
   * Shown on the return page after the provider's page (KAZI-1756): an order still awaiting payment reads as
   * "waiting" there, never as paid, and nothing on this screen leaves for the provider's page by itself.
   */
  returned?: boolean;
}

/**
 * The payment screen and what follows it (KAZI-1650; kazispace-ui plans-and-checkout: "The QR screen",
 * "The redirect screen", "Waiting for the result", "Outcomes", "Cancelling"). The server's state decides what is
 * shown; the QR is replaced at once when time runs out; leaving the screen does not cancel the order. A `redirect`
 * order (Alipay) shown again never sends the user away by itself: only **Pay now** does (KAZI-1756).
 */
export function OrderView({ locale, orderId, returned = false }: OrderViewProps) {
  const t = useTranslations("checkout");
  const tCommon = useTranslations("common");
  const tp = useTranslations("plans");
  const router = useRouter();
  const { order, state, loadFailed, notFound, offline, cancelling, cancel, startedAt, refresh } = useOrder(orderId);
  const { data: plans } = usePlans();
  // The dates of a finished order are not on the order: read the summary once it is done.
  const { data: summary } = useAccountSummary(state === "done");
  const [now, setNow] = useState(() => Date.now());
  const [cancelFailed, setCancelFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [payNowFailed, setPayNowFailed] = useState(false);
  // Back from the provider's page can show this screen from the browser's cache with Pay now still disabled: make it
  // usable again and ask the server where the order stands (it may have been paid meanwhile).
  usePageRestored(() => {
    setLeaving(false);
    void refresh();
  });
  const [announce, setAnnounce] = useState("");
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const announced = useRef<Set<number>>(new Set());

  const plansHref = `/${locale}/subscription`;
  const paymentsHref = `/${locale}/payments`;

  // A one-second clock while there is something to count (the QR countdown, the "taking longer" line).
  useEffect(() => {
    if (state !== "awaiting_payment" && state !== "received") return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [state]);

  // On the return page, an order that has reached its final state is forgotten for this tab: the outcome is on screen
  // now, and a later visit to the return page must not show this old order again (spec: the success screen once).
  useEffect(() => {
    if (returned && state && isFinal(state)) {
      forgetRedirectOrder(typeof window !== "undefined" ? window.sessionStorage : null, orderId);
    }
  }, [returned, state, orderId]);

  // The result is announced when it appears, and focus moves to its title.
  useEffect(() => {
    if (state) headingRef.current?.focus();
  }, [state]);

  const left = state === "awaiting_payment" ? secondsLeft(order?.expires_at, now) : null;
  useEffect(() => {
    if (left === null) return;
    for (const mark of COUNTDOWN_ANNOUNCE_AT) {
      if (left <= mark && !announced.current.has(mark)) {
        announced.current.add(mark);
        setAnnounce(mark === 0 ? t("expired") : t("expiresInAnnounce", { minutes: Math.max(1, Math.round(mark / 60)) }));
      }
    }
  }, [left, t]);

  // When the clock reaches zero the QR is replaced at once, without waiting for the next answer.
  useEffect(() => {
    if (state === "awaiting_payment" && left === 0) void refresh();
  }, [state, left, refresh]);

  const plan = plans?.plans.find((p) => p.plan_id === order?.plan_id) ?? null;
  const planKey = plan ? planNameKey(plan) : null;
  const planName = plan ? (planKey && tp.has(planKey) ? tp(planKey) : plan.family) : "";
  const amount = formatMoney(order?.amount, order?.currency, locale);

  /**
   * **Pay now** on a `redirect` order: read the order again (its address is signed for the moment it is read, so the
   * latest is the one to open), remember it for this tab, then leave in the same tab.
   */
  async function onPayNow() {
    setPayNowFailed(false);
    setLeaving(true);
    const res = await getOrder(orderId);
    const url = res.success && res.data ? redirectUrlOf(res.data) : null;
    if (!url) {
      setLeaving(false);
      setPayNowFailed(true);
      void refresh(); // the order may have moved on (paid, expired): show its real state
      return;
    }
    rememberRedirectOrder(typeof window !== "undefined" ? window.sessionStorage : null, orderId);
    goToProviderPage(url);
  }

  async function onCancel() {
    setCancelFailed(false);
    const result = await cancel();
    if (result === "cancelled") router.replace(plansHref);
    else if (result === "failed") setCancelFailed(true);
    // "moved_on": the order was paid or expired meanwhile; the screen now shows the real state.
  }

  const Title = ({ children }: { children: React.ReactNode }) => (
    <h1 ref={headingRef} tabIndex={-1} className="text-xl font-bold text-kazi-navy mb-3 outline-none">
      {children}
    </h1>
  );

  const sharedActions = (
    <div className="mt-4 flex flex-col gap-2">
      <Link href={plansHref}>
        <Button className="w-full min-h-[44px]">{t("buyAgain")}</Button>
      </Link>
    </div>
  );

  let body: React.ReactNode;
  if (notFound) {
    body = (
      <>
        <Title>{t("notFound")}</Title>
        <Link href={plansHref}><Button className="w-full min-h-[44px]">{tp("title")}</Button></Link>
      </>
    );
  } else if (!order || !state) {
    body = loadFailed ? (
      <div role="alert">
        <p className="text-sm text-red-600 mb-3">{t("loadFailed")}</p>
        <Button onClick={() => void refresh()}>{tCommon("tryAgain")}</Button>
      </div>
    ) : (
      <div aria-busy="true" data-testid="order-loading"><Skeleton className="h-64 w-full" /></div>
    );
  } else if (state === "awaiting_payment" && order.payment_instructions?.kind === "redirect") {
    // The redirect screen shown again (back from the provider's page, or opened from the plan page or Payments), or
    // the return page while the payment is still on its way. Neither leaves by itself.
    const canPay = !returned && redirectUrlOf(order) !== null;
    body = (
      <>
        <Title>{planName || t("payTitle")}</Title>
        <p className="text-2xl font-extrabold text-primary" data-testid="order-amount">{amount}</p>
        {returned ? (
          <p className="text-sm text-gray-700 my-4" role="status" data-testid="order-waiting">{t("waiting")}</p>
        ) : !canPay ? (
          <p className="text-sm text-gray-600 my-4" data-testid="order-elsewhere">{t("startedElsewhere")}</p>
        ) : null}
        {left !== null && left > 0 ? (
          <p className="text-center mt-2 text-lg tabular-nums" data-testid="order-countdown">
            {t("expiresIn", { time: formatCountdown(left) })}
          </p>
        ) : null}
        {left === 0 ? (
          <p className="text-center mt-2 text-sm text-gray-700" role="status" data-testid="order-checking">{t("checking")}</p>
        ) : null}
        {offline ? <p className="text-center text-sm text-amber-700 mt-2" role="status">{t("offlineWaiting")}</p> : null}
        {leaving ? <p className="text-center text-sm text-gray-700 mt-2" role="status" data-testid="order-redirecting">{t("redirecting")}</p> : null}
        {payNowFailed ? <p className="text-center text-sm text-red-600 mt-2" role="alert">{t("channelDown")}</p> : null}
        {cancelFailed ? <p className="text-center text-sm text-red-600 mt-2" role="alert">{t("channelDown")}</p> : null}
        {canPay ? (
          <Button
            className="w-full min-h-[44px] mt-4"
            disabled={leaving || left === 0}
            aria-busy={leaving}
            data-testid="order-pay-now"
            onClick={() => void onPayNow()}
          >
            {t("payNow")}
          </Button>
        ) : null}
        {returned ? (
          <Link href={paymentsHref}>
            <Button variant="outline" className="w-full min-h-[44px] mt-4">{t("viewPayments")}</Button>
          </Link>
        ) : (
          <Button
            variant="outline"
            className="w-full min-h-[44px] mt-2"
            disabled={cancelling || leaving}
            onClick={() => void onCancel()}
          >
            {t("cancel")}
          </Button>
        )}
      </>
    );
  } else if (state === "awaiting_payment") {
    const code = order.payment_instructions?.kind === "native_qr" ? order.payment_instructions.code_url : null;
    body = (
      <>
        <Title>{planName || t("payTitle")}</Title>
        <p className="text-2xl font-extrabold text-primary" data-testid="order-amount">{amount}</p>
        {code ? (
          <div className="my-4 flex justify-center">
            <QrCode value={code} label={t("qrAlt")} fallback={<p className="text-sm text-gray-600" data-testid="order-elsewhere">{t("startedElsewhere")}</p>} />
          </div>
        ) : (
          <p className="text-sm text-gray-600 my-4" data-testid="order-elsewhere">{t("startedElsewhere")}</p>
        )}
        {code ? <p className="text-sm text-gray-700 text-center">{t("scanInstruction")}</p> : null}
        {code && left !== null && left > 0 ? (
          <p className="text-center mt-2 text-lg tabular-nums" data-testid="order-countdown">
            {t("expiresIn", { time: formatCountdown(left) })}
          </p>
        ) : null}
        {/* The device clock can run ahead of the server's: at zero, say so instead of a stopped 00:00. */}
        {code && left === 0 ? (
          <p className="text-center mt-2 text-sm text-gray-700" role="status" data-testid="order-checking">{t("checking")}</p>
        ) : null}
        {offline ? <p className="text-center text-sm text-amber-700 mt-2" role="status">{t("offlineWaiting")}</p> : null}
        {cancelFailed ? <p className="text-center text-sm text-red-600 mt-2" role="alert">{t("channelDown")}</p> : null}
        <Button
          variant="outline"
          className="w-full min-h-[44px] mt-4"
          disabled={cancelling}
          onClick={() => void onCancel()}
        >
          {t("cancel")}
        </Button>
      </>
    );
  } else if (state === "received") {
    const slow = now - startedAt > RECEIVED_SLOW_AFTER_MS;
    body = (
      <>
        <Title>{t("receivedTitle")}</Title>
        <p className="text-sm text-gray-700">{slow ? t("receivedSlow") : t("received")}</p>
        {slow ? (
          <Link href={paymentsHref}><Button variant="outline" className="w-full min-h-[44px] mt-4">{t("viewPayments")}</Button></Link>
        ) : null}
      </>
    );
  } else if (state === "done") {
    const nextStarts = order.effective === "next_period" ? parseUtc(summary?.next_period_order?.starts_at) : null;
    const validUntil =
      order.effective === "immediate" || (plan?.kind === "subscription" && order.effective !== "next_period")
        ? parseUtc(summary?.subscription?.period_end)
        : null;
    body = (
      <>
        <Title>{order.effective === "next_period" ? t("nextPeriodTitle") : t("doneTitle")}</Title>
        {order.paid_late ? <p className="text-sm text-gray-600 mb-2">{t("paidLate")}</p> : null}
        {order.credits_added != null ? (
          <p className="text-sm text-gray-800">{t("creditsAdded", { credits: order.credits_added })}</p>
        ) : null}
        {order.new_balance != null ? (
          <p className="text-sm text-gray-800">{t("newBalance", { balance: order.new_balance })}</p>
        ) : null}
        {nextStarts ? <p className="text-sm text-gray-800">{t("nextPeriodStarts", { date: formatDate(nextStarts, locale) })}</p> : null}
        {validUntil ? <p className="text-sm text-gray-800">{t("validUntil", { date: formatDate(validUntil, locale) })}</p> : null}
        <div className="mt-4 flex flex-col gap-2">
          <Link href={`/${locale}/mine`}><Button className="w-full min-h-[44px]">{tCommon("done")}</Button></Link>
          <Link href={paymentsHref}><Button variant="outline" className="w-full min-h-[44px]">{t("viewPayments")}</Button></Link>
        </div>
      </>
    );
  } else if (state === "expired") {
    body = (
      <>
        <Title>{t("expired")}</Title>
        {sharedActions}
        <Link href={`/${locale}/mine`}><Button variant="outline" className="w-full min-h-[44px] mt-2">{tCommon("close")}</Button></Link>
      </>
    );
  } else if (state === "cancelled") {
    body = (
      <>
        <Title>{t("cancelledTitle")}</Title>
        {sharedActions}
      </>
    );
  } else if (state === "failed") {
    body = (
      <>
        <Title>{t("failed")}</Title>
        {sharedActions}
        <p className="text-sm text-gray-600 mt-3">{t("contactSupport")}</p>
      </>
    );
  } else if (state === "needs_help") {
    body = (
      <>
        <Title>{t("needsHelpTitle")}</Title>
        <p className="text-sm text-gray-700">{t("needsHelp")}</p>
        <p className="text-sm mt-2">{t("orderNumber")}: <span className="font-mono">{order.order_id}</span></p>
        <p className="text-sm text-gray-600 mt-3">{t("contactSupport")}</p>
        <Link href={`/${locale}/mine`}><Button variant="outline" className="w-full min-h-[44px] mt-4">{tCommon("close")}</Button></Link>
      </>
    );
  } else {
    body = (
      <>
        <Title>{t("refunded")}</Title>
        <Link href={paymentsHref}><Button variant="outline" className="w-full min-h-[44px] mt-4">{t("viewPayments")}</Button></Link>
      </>
    );
  }

  return (
    <div className="h-full overflow-y-auto bg-gray-50">
      <div className="px-4 pt-2 max-w-content mx-auto">
        <BackLink href={plansHref} label={tp("title")} />
      </div>
      <div className="pt-2 pb-6 px-4 max-w-md mx-auto" data-testid="order-page" data-state={state ?? "loading"}>
        <Card>
          <CardContent className="p-5">{body}</CardContent>
        </Card>
        <p className="sr-only" aria-live="polite" data-testid="order-announce">{announce}</p>
      </div>
    </div>
  );
}
