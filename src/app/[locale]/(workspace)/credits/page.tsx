"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { BackLink } from "@/components/navigation/back-link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getAccountSummary } from "@/lib/api-client";
import type { AccountSummary } from "@/lib/billing/checkout";
import { formatCredits, formatDate } from "@/lib/billing/ledger";
import { topLevelHref } from "@/lib/top-level-nav";

interface CreditsPageProps {
  params: { locale: string };
}

const BUCKETS = ["subscription", "purchased", "bonus"] as const;

/**
 * Credits page (KAZI-1768; kazispace-ui docs/patterns/credits.md, "Credits page"). Opened from the balance chip
 * in the nav (`session-nav-primary-chrome.tsx`); Me links to the history page `/ledger` instead. It shows the
 * balance, where it came from (only the parts that are not zero), the end of the current subscription period,
 * the history and buying.
 */
export default function CreditsPage({ params }: CreditsPageProps) {
  const { locale } = params;
  const t = useTranslations("credits");
  const tNav = useTranslations("nav");
  const tCommon = useTranslations("common");
  const [summary, setSummary] = useState<AccountSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    const res = await getAccountSummary();
    if (res.success && res.data) setSummary(res.data);
    else setFailed(true);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const credits = summary?.credits;
  const sub = summary?.subscription;
  const subscriptionUntil = sub && !sub.period_over && sub.period_end ? formatDate(sub.period_end, locale) : "";

  return (
    <div className="h-full overflow-y-auto bg-gray-50">
      <div className="px-4 pt-2 max-w-content mx-auto">
        <BackLink href={topLevelHref(locale, "me")} label={tNav("me")} />
      </div>
      <div className="pt-2 pb-6 px-4 max-w-content mx-auto" data-testid="credits-page">
        <h1 className="text-2xl font-bold text-kazi-navy mb-6">{t("title")}</h1>

        {loading ? (
          <div className="space-y-2 mb-6" aria-busy="true" data-testid="credits-loading">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : failed || !credits ? (
          <div role="alert" className="text-center py-8">
            <p className="text-sm text-red-600 mb-3">{t("loadFailed")}</p>
            <Button onClick={() => void load()}>{tCommon("tryAgain")}</Button>
          </div>
        ) : (
          <Card className="mb-4">
            <CardContent className="p-6">
              <p className="text-sm text-gray-500">{t("balance")}</p>
              <p className="text-4xl font-extrabold text-kazi-navy" data-testid="credits-balance">
                {formatCredits(credits.balance, locale)}
              </p>
              <dl className="mt-4 space-y-2 text-sm" data-testid="credits-buckets">
                {BUCKETS.map((bucket) => {
                  const value = credits[bucket] ?? 0;
                  if (!value) return null;
                  return (
                    <div key={bucket} data-testid={`credits-bucket-${bucket}`}>
                      <div className="flex justify-between">
                        <dt className="text-gray-600">{t(`bucket.${bucket}`)}</dt>
                        <dd className="font-medium">{formatCredits(value, locale)}</dd>
                      </div>
                      {bucket === "subscription" && subscriptionUntil ? (
                        <p className="text-xs text-gray-500" data-testid="credits-subscription-until">
                          {t("subscriptionUntil", { date: subscriptionUntil })}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </dl>
            </CardContent>
          </Card>
        )}

        <Link
          href={`/${locale}/ledger`}
          className="flex items-center justify-between rounded-lg bg-white px-4 min-h-[48px] mb-6 border"
          data-testid="credits-history-link"
        >
          <span className="font-medium">{t("historyLink")}</span>
          <ChevronRight className="w-4 h-4 text-gray-400" aria-hidden="true" />
        </Link>

        <Link href={`/${locale}/subscription?first=pack`}>
          <Button className="w-full py-6">{t("buy")}</Button>
        </Link>
      </div>
    </div>
  );
}
