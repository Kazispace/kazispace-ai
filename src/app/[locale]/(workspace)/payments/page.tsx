"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BackLink } from "@/components/navigation/back-link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { usePlans } from "@/hooks/use-plans";
import { listOrders } from "@/lib/api-client";
import { planNameKey } from "@/components/billing/plan-name";
import {
  formatDate,
  formatMoney,
  isOpen,
  orderState,
  parseUtc,
  type OrderListItem,
  type OrderState,
} from "@/lib/billing/checkout";
import { topLevelHref } from "@/lib/top-level-nav";

interface PaymentsPageProps {
  params: { locale: string };
}

/**
 * Me → Payments (KAZI-1650; kazispace-ui plans-and-checkout, "Payments history"): the user's orders, newest first,
 * 20 a page. An open order returns to its payment screen; any other row opens its detail.
 */
export default function PaymentsPage({ params }: PaymentsPageProps) {
  const { locale } = params;
  const t = useTranslations("payments");
  const tp = useTranslations("plans");
  const tNav = useTranslations("nav");
  const tc = useTranslations("checkout");
  const tCommon = useTranslations("common");
  const { data: plans } = usePlans();
  const [rows, setRows] = useState<OrderListItem[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);

  const load = useCallback(async (before?: string | null) => {
    if (before) setMoreBusy(true);
    else setLoading(true);
    setFailed(false);
    const res = await listOrders(before ?? undefined);
    if (res.success && res.data) {
      setRows((prev) => (before ? [...prev, ...res.data!.orders] : res.data!.orders));
      setNext(res.data.next_before);
    } else {
      setFailed(true);
    }
    setLoading(false);
    setMoreBusy(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // An order for a plan no longer sold has a neutral name: the plan id is internal and never shown.
  const nameOf = (row: OrderListItem) => {
    const plan = plans?.plans.find((p) => p.plan_id === row.plan_id);
    const key = plan ? planNameKey(plan) : row.plan_family === "pack" ? "pack.name" : row.plan_family ? `family.${row.plan_family}` : null;
    return key && tp.has(key) ? tp(key) : t("pastOrder");
  };
  const stateLabel = (state: OrderState) => (t.has(`state.${state}`) ? t(`state.${state}`) : state);

  return (
    <div className="h-full overflow-y-auto bg-gray-50">
      <div className="px-4 pt-2 max-w-content mx-auto">
        <BackLink href={topLevelHref(locale, "me")} label={tNav("me")} />
      </div>
      <div className="pt-2 pb-6 px-4 max-w-content mx-auto" data-testid="payments-page">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-2xl font-bold text-kazi-navy">{t("title")}</h1>
          <Link href={`/${locale}/subscription`} className="text-sm text-primary underline">{t("plansLink")}</Link>
        </div>

        {loading ? (
          <div className="space-y-2" aria-busy="true" data-testid="payments-loading">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : failed && rows.length === 0 ? (
          <div role="alert" className="text-center py-8">
            <p className="text-sm text-red-600 mb-3">{t("loadFailed")}</p>
            <Button onClick={() => void load()}>{tCommon("tryAgain")}</Button>
          </div>
        ) : rows.length === 0 ? (
          <div className="text-center py-8" data-testid="payments-empty">
            <p className="text-gray-500 mb-3">{t("empty")}</p>
            <Link href={`/${locale}/subscription`}><Button>{t("plansLink")}</Button></Link>
          </div>
        ) : (
          <ul className="space-y-2" data-testid="payments-list">
            {rows.map((row) => {
              const state = orderState({ state: row.state, payment_status: "", fulfillment_status: "" });
              const open = isOpen(state);
              const created = parseUtc(row.created_at);
              const head = (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{nameOf(row)}</p>
                    <p className="text-xs text-gray-500">{formatDate(created, locale)}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-semibold">{formatMoney(row.amount, row.currency, locale)}</p>
                    <p className="text-xs text-gray-600" data-testid="payment-state">{stateLabel(state)}</p>
                  </div>
                </div>
              );
              return (
                <li key={row.order_id}>
                  <Card>
                    {open ? (
                      <Link href={`/${locale}/orders/${encodeURIComponent(row.order_id)}`} className="block min-h-[44px]">
                        <CardContent className="p-4">{head}</CardContent>
                      </Link>
                    ) : (
                      <button
                        type="button"
                        className="block w-full text-left min-h-[44px]"
                        aria-expanded={opened === row.order_id}
                        onClick={() => setOpened(opened === row.order_id ? null : row.order_id)}
                      >
                        <CardContent className="p-4">
                          {head}
                          {opened === row.order_id ? (
                            <dl className="mt-3 text-xs text-gray-600 space-y-1" data-testid="payment-detail">
                              <div className="flex justify-between"><dt>{t("orderNumber")}</dt><dd className="font-mono">{row.order_id}</dd></div>
                              <div className="flex justify-between"><dt>{t("amount")}</dt><dd>{formatMoney(row.amount, row.currency, locale)}</dd></div>
                              <div className="flex justify-between"><dt>{t("created")}</dt><dd>{formatDate(created, locale)}</dd></div>
                              {row.paid_at ? (
                                <div className="flex justify-between"><dt>{t("paid")}</dt><dd>{formatDate(parseUtc(row.paid_at), locale)}</dd></div>
                              ) : null}
                            </dl>
                          ) : null}
                        </CardContent>
                      </button>
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        )}

        {failed && rows.length > 0 ? (
          <p role="alert" className="text-sm text-red-600 mt-3 text-center" data-testid="payments-more-failed">{t("loadFailed")}</p>
        ) : null}
        {next ? (
          <Button variant="outline" className="w-full min-h-[44px] mt-4" disabled={moreBusy} onClick={() => void load(next)}>
            {t("loadMore")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
