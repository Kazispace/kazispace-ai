"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { BackLink } from "@/components/navigation/back-link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Check } from "lucide-react";
import { useBilling } from "@/hooks/use-billing";
import { planBadgeKey } from "@/lib/api-mappers";
import { getSurfacePath } from "@/lib/agent-transition/surfaces";
import { topLevelHref } from "@/lib/top-level-nav";

interface SubscriptionPageProps {
  params: { locale: string };
}

/**
 * Back returns to the screen that opened this one (kazispace-ui page header spec,
 * "Back target"): Chat when an upgrade prompt there added `?return=chat`, Radio for
 * `?return=radio` (D37), Messages for `?return=messages` (a system message about the subscription,
 * KAZI-1603), else Me.
 */
function SubscriptionBackLinkFromParams({ locale }: { locale: string }) {
  const tNav = useTranslations("nav");
  const from = useSearchParams()?.get("return");
  const fromChat = from === "chat";
  // Chat here is the conversation that raised the prompt: the main chat, ⛔ the Space tab
  // (which opens the latest Space, not the conversation the user came from).
  if (fromChat) {
    return <BackLink href={getSurfacePath(locale, "clinic")} label={tNav("chat")} />;
  }
  // Opened from the Radio destination's plan line (D37): back returns to Radio.
  if (from === "radio") {
    return <BackLink href={topLevelHref(locale, "radio")} label={tNav("radio")} />;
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

export default function SubscriptionPage({ params }: SubscriptionPageProps) {
  const t = useTranslations("billing");
  const tMine = useTranslations("mine");
  const { locale } = params;
  const { plan, isLoading } = useBilling();
  const badgeKey = planBadgeKey(plan);

  const proFeatures = [
    t("proFeature1"),
    t("proFeature2"),
    t("proFeature3"),
    t("proFeature4"),
  ];

  return (
    <div className="h-full overflow-y-auto bg-gray-50">
      <div className="px-4 pt-2 max-w-content mx-auto">
        <SubscriptionBackLink locale={locale} />
      </div>
      <div className="pt-2 pb-6 px-4 max-w-content mx-auto">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-kazi-navy">{t("subscriptionTitle")}</h1>
          {!isLoading && (
            <Badge variant="secondary">{tMine(badgeKey)}</Badge>
          )}
        </div>

        {/* KAZI-1560: the Career Sprint tab is gone; Pro is the only plan, so no tab list. */}
        <div className="space-y-4" data-testid="subscription-pro">
          <p className="text-sm text-gray-600">{t("proTabDesc")}</p>
          <Card className="border-2 border-primary">
            <CardContent className="p-6">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-xl font-bold">{t("proMonthlyName")}</h3>
                  <p className="text-3xl font-extrabold text-primary mt-1">
                    $19<span className="text-base text-gray-500">/mo</span>
                  </p>
                </div>
                <Badge>{t("savePercentage")}</Badge>
              </div>
              <ul className="space-y-3 mb-6">
                {proFeatures.map((feature) => (
                  <li key={feature} className="flex items-center gap-2 text-sm">
                    <Check className="w-4 h-4 text-green-500 shrink-0" /> {feature}
                  </li>
                ))}
              </ul>
              <Button className="w-full">{t("payNow")}</Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
