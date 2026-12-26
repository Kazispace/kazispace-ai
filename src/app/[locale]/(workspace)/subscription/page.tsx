"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { BackLink } from "@/components/navigation/back-link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccountSummary, usePlans } from "@/hooks/use-plans";
import { usePageRestored } from "@/hooks/use-page-restored";
import { createOrder } from "@/lib/api-client";
import { goToProviderPage } from "@/lib/billing/navigate";
import { getSurfacePath } from "@/lib/agent-transition/surfaces";
import { topLevelHref } from "@/lib/top-level-nav";
import { radioHomeHref } from "@/lib/radio/routes";
import { useUIStore } from "@/lib/store";
import { planNameKey } from "@/components/billing/plan-name";
import {
  deviceKind,
  formatDate,
  formatMoney,
  methodNameKeys,
  noMethodLineKey,
  offeredMethods,
  orderErrorKind,
  orderPlans,
  redirectUrlOf,
  rememberRedirectOrder,
  showsListPrice,
  subscriptionEndShown,
  type OrderErrorKind,
  type PlanOut,
  type ProviderOut,
} from "@/lib/billing/checkout";
import { useChinaSite } from "@/lib/china-site";

interface SubscriptionPageProps {
  params: { locale: string };
}

/**
 * Back returns to the screen that opened this one (kazispace-ui page header spec,
 * "Back target"): Chat when an upgrade prompt there added `?return=chat`, Radio for
 * `?return=radio` (D37), Listening for `?return=listening` (KAZI-1737), Messages for `?return=messages` (a system message about the subscription,
 * KAZI-1603), else Me.
 */
function SubscriptionBackLinkFromParams({ locale }: { locale: string }) {
  const tNav = useTranslations("nav");
  const from = useSearchParams()?.get("return");
  const chinaSite = useChinaSite();
  const fromChat = from === "chat";
  // Chat here is the conversation that raised the prompt: the main chat, ⛔ the Space tab
  // (which opens the latest Space, not the conversation the user came from).
  if (fromChat) {
    return <BackLink href={getSurfacePath(locale, "clinic")} label={tNav("chat")} />;
  }
  // Opened from the Radio tab's plan line (D37): back returns to the Radio tab (KAZI-1737, D72 (3)).
  // ❌ Not on the China site, which has no Radio (KAZI-1733, D70): back returns to Me there.
  if (from === "radio" && chinaSite === false) {
    return <BackLink href={radioHomeHref(locale)} label={tNav("radio")} />;
  }
  // Opened from a practice tab's plan line (KAZI-1737; easy-listening.md, Who sees it): back returns to Listening.
  if (from === "listening") {
    return <BackLink href={topLevelHref(locale, "listening")} label={tNav("listening")} />;
  }
  if (from === "messages") {
    return <BackLink href={topLevelHref(locale, "messages")} label={tNav("messages")} />;
  }
  return <BackLink href={topLevelHref(locale, "me")} label={tNav("me")} />;
}

function SubscriptionBackLink({ locale }: { locale: string }) {
  const tNav = useTranslations("nav");
  return (
    <Suspense fallback={<BackLink href={topLevelHref(locale, "me")} label={tNav("me")} />}>
      <SubscriptionBackLinkFromParams locale={locale} />
    </Suspense>
  );
}

/** `?first=pack` (a not-enough-credits entry): the credit packs come first. */
function usePackFirst(): boolean {
  return useSearchParams()?.get("first") === "pack";
}

/**
 * The plan page (KAZI-1650; kazispace-ui plans-and-checkout, "The plan page" and "Payment methods").
 * The price shown is the server's; the methods offered are the server's, narrowed to what this device completes.
 */
function PlanPageBody({ locale }: { locale: string }) {
  const t = useTranslations("plans");
  const tc = useTranslations("checkout");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const packFirst = usePackFirst();
  const isTelegramMiniApp = useUIStore((s) => s.isTelegramMiniApp);
  const { data, loading, failed, reload } = usePlans();
  const { data: summary } = useAccountSummary();
  const [device, setDevice] = useState(() => deviceKind("", isTelegramMiniApp));
  const [busy, setBusy] = useState<string | null>(null);
  const busyRef = useRef(false); // a second tap in the same tick sees this before the state has re-rendered
  const [choosing, setChoosing] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ planId: string | null; kind: OrderErrorKind } | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  // Back from the provider's page can show this page from the browser's cache, as it was left ("leaving…", Buy
  // disabled): start again from a usable page. Buying again returns the same open order (one per plan and channel).
  usePageRestored(() => {
    busyRef.current = false;
    setBusy(null);
    setRedirecting(false);
  });

  useEffect(() => {
    setDevice(deviceKind(typeof navigator !== "undefined" ? navigator.userAgent : "", isTelegramMiniApp));
  }, [isTelegramMiniApp]);

  const methods = useMemo(() => offeredMethods(data?.providers ?? [], device), [data, device]);
  const plans = useMemo(() => orderPlans(data?.plans ?? [], packFirst), [data, packFirst]);
  const sub = summary?.subscription ?? null;
  const end = subscriptionEndShown(sub, Date.now());

  const methodName = (m: ProviderOut) => {
    const key = methodNameKeys(m).find((k) => tc.has(k));
    return key ? tc(key) : m.provider_id;
  };

  const nameOf = (plan: PlanOut) => {
    const key = planNameKey(plan);
    return t.has(key) ? t(key) : plan.family;
  };

  async function buy(plan: PlanOut, method: ProviderOut) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(plan.plan_id);
    setProblem(null);
    setChoosing(null);
    const res = await createOrder(plan.plan_id, method.provider_id);
    if (res.success && res.data) {
      const order = res.data;
      const url = redirectUrlOf(order);
      if (url) {
        // `redirect` (Alipay, KAZI-1756): remember the order for this tab, then leave in the same tab. Buy is the
        // user's own tap, so going to the provider's page here is never a loop; only a page that opens by itself
        // (the order page, the return page) must not send the user away.
        rememberRedirectOrder(typeof window !== "undefined" ? window.sessionStorage : null, order.order_id);
        setRedirecting(true);
        goToProviderPage(url);
        return; // the button stays disabled while the browser leaves
      }
      router.push(`/${locale}/orders/${encodeURIComponent(order.order_id)}`);
      return; // the button stays disabled while the next screen opens
    }
    busyRef.current = false;
    const kind = orderErrorKind(res);
    setProblem({ planId: plan.plan_id, kind });
    setBusy(null);
    // The plan list or the method list changed under the user: ask again.
    if (kind === "planUnavailable" || kind === "methodUnavailable" || kind === "channelDown") void reload();
  }

  function onBuy(plan: PlanOut) {
    if (methods.length === 1) void buy(plan, methods[0]);
    else if (methods.length > 1) setChoosing(plan.plan_id);
  }

  const problemText = (kind: OrderErrorKind) => {
    switch (kind) {
      case "planUnavailable":
        return t("unavailable");
      case "methodUnavailable":
        return tc("methodUnavailable");
      case "nextPeriodPaid":
        return t("nextPeriodPaid");
      case "channelDown":
        return tc("channelDown");
      case "networkError":
        return tc("networkError");
      default:
        return tc("genericError");
    }
  };

  return (
    <div className="pt-2 pb-6 px-4 max-w-content mx-auto" data-testid="plan-page">
      <h1 className="text-2xl font-bold text-kazi-navy mb-4">{t("title")}</h1>

      <section aria-labelledby="plans-account" className="mb-6" data-testid="plans-account">
        <h2 id="plans-account" className="text-sm font-semibold text-gray-500 mb-2">{t("account")}</h2>
        <Card>
          <CardContent className="p-4 space-y-1">
            <p className="text-sm text-gray-600">
              {t("balanceLabel")}:{" "}
              <span className="font-semibold text-kazi-navy">{summary ? summary.credits.balance : "…"}</span>
            </p>
            {summary ? (
              sub ? (
                <p className="text-sm text-gray-600">
                  {end ? t("validUntil", { date: formatDate(end, locale) }) : t("periodEnded")}
                </p>
              ) : (
                <p className="text-sm text-gray-600">{t("noPlan")}</p>
              )
            ) : null}
          </CardContent>
        </Card>
      </section>

      {loading ? (
        <div className="space-y-3" aria-busy="true" data-testid="plans-loading">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : failed ? (
        <div role="alert" className="text-center py-8">
          <p className="text-sm text-red-600 mb-3">{t("loadFailed")}</p>
          <Button onClick={() => void reload()}>{tCommon("tryAgain")}</Button>
        </div>
      ) : plans.length === 0 ? (
        <p className="text-center text-gray-500 py-8">{t("empty")}</p>
      ) : (
        <ul className="space-y-4" data-testid="plan-list">
          {plans.map((plan) => {
            const isBusy = busy === plan.plan_id;
            const planProblem = problem && problem.planId === plan.plan_id ? problem.kind : null;
            const nextPaid = planProblem === "nextPeriodPaid";
            return (
              <li key={plan.plan_id}>
                <Card data-testid={`plan-card-${plan.plan_id}`}>
                  <CardContent className="p-5">
                    <h3 className="text-lg font-bold">{nameOf(plan)}</h3>
                    <p className="mt-1 flex items-baseline gap-2">
                      <span className="text-2xl font-extrabold text-primary">
                        {formatMoney(plan.price, plan.currency, locale)}
                      </span>
                      {showsListPrice(plan) ? (
                        <s className="text-sm text-gray-400">{formatMoney(plan.list_price, plan.currency, locale)}</s>
                      ) : null}
                    </p>
                    <p className="text-sm text-gray-600 mt-2">
                      {plan.kind === "pack"
                        ? t("once", { credits: plan.credits })
                        : t("perMonth", { credits: plan.credits })}
                    </p>
                    {plan.kind === "pack" ? <p className="text-xs text-gray-500">{t("neverExpires")}</p> : null}

                    <div className="mt-4">
                      {nextPaid ? (
                        <p className="text-sm text-gray-700" role="status">{t("nextPeriodPaid")}</p>
                      ) : methods.length === 0 ? (
                        <p className="text-sm text-gray-600" data-testid="no-method-line">
                          {tc(noMethodLineKey(device))}
                        </p>
                      ) : choosing === plan.plan_id ? (
                        <div role="group" aria-label={tc("chooseMethod")} className="space-y-2">
                          <p className="text-sm font-medium">{tc("chooseMethod")}</p>
                          {methods.map((m) => (
                            <Button
                              key={m.provider_id}
                              variant="outline"
                              className="w-full min-h-[44px] justify-start"
                              onClick={() => void buy(plan, m)}
                            >
                              {methodName(m)}
                            </Button>
                          ))}
                        </div>
                      ) : (
                        <>
                          <Button
                            className="w-full min-h-[44px]"
                            disabled={busy !== null}
                            aria-busy={isBusy}
                            onClick={() => onBuy(plan)}
                          >
                            {isBusy ? (redirecting ? tc("redirecting") : tc("creating")) : plan.kind === "pack" ? t("buy") : t("subscribe")}
                          </Button>
                          {methods.length === 1 ? (
                            <p className="text-xs text-gray-500 mt-1 text-center">
                              {tc("payWith", { method: methodName(methods[0]) })}
                            </p>
                          ) : null}
                        </>
                      )}
                      {planProblem && !nextPaid ? (
                        <p role="alert" className="text-sm text-red-600 mt-2">{problemText(planProblem)}</p>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {problem && problem.planId === null ? (
        <p role="alert" className="text-sm text-red-600 mt-3">{problemText(problem.kind)}</p>
      ) : null}

      {/* About subscriptions only: not shown where just credit packs are sold. */}
      {plans.some((plan) => plan.kind !== "pack") ? (
        <p className="text-xs text-gray-500 mt-6">{t("finePrint")}</p>
      ) : null}
    </div>
  );
}

export default function SubscriptionPage({ params }: SubscriptionPageProps) {
  const { locale } = params;
  return (
    <div className="h-full overflow-y-auto bg-gray-50">
      <div className="px-4 pt-2 max-w-content mx-auto">
        <SubscriptionBackLink locale={locale} />
      </div>
      <Suspense fallback={null}>
        <PlanPageBody locale={locale} />
      </Suspense>
    </div>
  );
}
