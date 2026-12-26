"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BackLink } from "@/components/navigation/back-link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getLedgerPage } from "@/lib/api-client";
import {
  dayHeading,
  deviceTimeZone,
  entryLabelKey,
  featureLabelKey,
  formatCredits,
  formatEntryTime,
  formatSignedCredits,
  isoDateIn,
  type LedgerDayOut,
} from "@/lib/billing/ledger";
import { useChinaSite } from "@/lib/china-site";
import { topLevelHref } from "@/lib/top-level-nav";

interface LedgerPageProps {
  params: { locale: string };
}

/**
 * Me → Credit history (KAZI-1768; kazispace-ui docs/patterns/credits.md, "Credit history page"): days in the
 * device's time zone, newest first; each day's additions one by one, then its usage merged per feature. Pages by
 * `next_before`.
 */
export default function LedgerPage({ params }: LedgerPageProps) {
  const { locale } = params;
  const t = useTranslations("credits");
  const tNav = useTranslations("nav");
  const tCommon = useTranslations("common");
  const chinaSite = useChinaSite();
  const tz = useMemo(() => deviceTimeZone(), []);
  const [days, setDays] = useState<LedgerDayOut[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [focusDate, setFocusDate] = useState<string | null>(null);
  const firstNew = useRef<HTMLHeadingElement | null>(null);
  // The zone the server grouped the days in (its `tz`): the device zone, or UTC when the server did not know the
  // device zone and the page was asked for again without it (ai#403 review). Headings and times use it, so a row
  // always sits under its own day; later pages ask in the same zone.
  const [zone, setZone] = useState<string | undefined>(tz);
  const zoneRef = useRef<string | undefined>(tz);

  const load = useCallback(
    async (before?: string | null) => {
      if (before) setMoreBusy(true);
      else setLoading(true);
      setFailed(false);
      const res = await getLedgerPage({ tz: before ? zoneRef.current : tz, before });
      if (res.success && res.data) {
        const page = res.data;
        zoneRef.current = page.tz;
        setZone(page.tz);
        setDays((prev) => (before ? [...prev, ...page.days] : page.days));
        setNext(page.next_before);
        if (before) setFocusDate(page.days[0]?.date ?? null);
      } else {
        setFailed(true);
      }
      setLoading(false);
      setMoreBusy(false);
    },
    [tz],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (focusDate) firstNew.current?.focus();
  }, [focusDate, days]);

  const today = isoDateIn(new Date(), zone);
  const headingOf = (date: string) => {
    const h = dayHeading(date, today, locale);
    return h.kind === "today" ? t("history.today") : h.kind === "yesterday" ? t("history.yesterday") : h.text;
  };

  return (
    <div className="h-full overflow-y-auto bg-gray-50">
      <div className="px-4 pt-2 max-w-content mx-auto">
        <BackLink href={topLevelHref(locale, "me")} label={tNav("me")} />
      </div>
      <div className="pt-2 pb-6 px-4 max-w-content mx-auto" data-testid="ledger-page">
        <h1 className="text-2xl font-bold text-kazi-navy mb-6">{t("history.title")}</h1>

        {loading ? (
          <div className="space-y-2" aria-busy="true" data-testid="ledger-loading">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : failed && days.length === 0 ? (
          <div role="alert" className="text-center py-8">
            <p className="text-sm text-red-600 mb-3">{t("history.loadFailed")}</p>
            <Button onClick={() => void load()}>{tCommon("tryAgain")}</Button>
          </div>
        ) : days.length === 0 ? (
          <div className="text-center py-8" data-testid="ledger-empty">
            <p className="text-gray-500 mb-3">{t("history.empty")}</p>
            <Link href={`/${locale}/subscription?first=pack`}>
              <Button>{t("buy")}</Button>
            </Link>
          </div>
        ) : (
          <div className="space-y-6" data-testid="ledger-days">
            {days.map((day) => (
              <section key={day.date} aria-labelledby={`ledger-day-${day.date}`} data-testid="ledger-day">
                <h2
                  id={`ledger-day-${day.date}`}
                  ref={day.date === focusDate ? firstNew : undefined}
                  tabIndex={day.date === focusDate ? -1 : undefined}
                  className="text-sm font-semibold text-gray-600 mb-2"
                >
                  {headingOf(day.date)}
                </h2>
                <Card>
                  <CardContent className="p-0 divide-y">
                    {day.entries.map((entry, i) => {
                      const body = (
                        <div className="flex items-center justify-between gap-3 p-4">
                          <div className="min-w-0">
                            <p className="font-medium truncate" data-testid="ledger-entry-label">
                              {t(entryLabelKey(entry.type))}
                            </p>
                            <p className="text-xs text-gray-500">
                              {formatEntryTime(entry.at, locale, zone)}
                              {entry.order_id ? ` · ${t("history.order", { orderId: entry.order_id })}` : ""}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-semibold" data-testid="ledger-entry-amount">
                              {formatSignedCredits(entry.amount, locale)}
                            </p>
                            <p className="text-xs text-gray-500">
                              {t("history.balanceAfter", { amount: formatCredits(entry.balance_after, locale) })}
                            </p>
                          </div>
                        </div>
                      );
                      return entry.order_id ? (
                        <Link
                          key={`e${i}`}
                          href={`/${locale}/orders/${encodeURIComponent(entry.order_id)}`}
                          className="block min-h-[44px]"
                          data-testid="ledger-entry"
                        >
                          {body}
                        </Link>
                      ) : (
                        <div key={`e${i}`} data-testid="ledger-entry">
                          {body}
                        </div>
                      );
                    })}
                    {day.usage.map((line) => (
                      <div
                        key={`u${line.feature}`}
                        className="flex items-center justify-between gap-3 p-4"
                        data-testid="ledger-usage"
                      >
                        <div className="min-w-0">
                          <p className="font-medium truncate">{t(featureLabelKey(line.feature, chinaSite !== false))}</p>
                          {line.count > 0 ? (
                            <p className="text-xs text-gray-500">{t("history.usageCount", { count: line.count })}</p>
                          ) : null}
                        </div>
                        <p className="font-semibold shrink-0" data-testid="ledger-usage-amount">
                          {formatSignedCredits(line.amount, locale)}
                        </p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </section>
            ))}
          </div>
        )}

        {failed && days.length > 0 ? (
          <div role="alert" className="text-center mt-4" data-testid="ledger-more-failed">
            <p className="text-sm text-red-600 mb-2">{t("history.loadFailed")}</p>
            <Button variant="outline" onClick={() => void load(next)}>
              {tCommon("tryAgain")}
            </Button>
          </div>
        ) : next ? (
          <Button
            variant="outline"
            className="w-full min-h-[44px] mt-4"
            disabled={moreBusy}
            onClick={() => void load(next)}
          >
            {t("history.loadMore")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
