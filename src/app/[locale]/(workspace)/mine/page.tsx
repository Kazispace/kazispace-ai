"use client";

import { useEffect, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { ClearRadioDataRow } from "@/components/radio/clear-radio-data-row";
import { ClearFunListeningRow } from "@/components/listening/clear-fun-listening-row";
import { MyMemoryRow } from "@/components/memory/my-memory-row";
import { WechatMiniRow } from "@/components/me/wechat-mini-row";
import { ClearSceneRecords } from "@/components/scenes/scene-records";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuthStore } from "@/lib/store";
import { useBilling } from "@/hooks/use-billing";
import { useNbaAction } from "@/hooks/use-nba-action";
import { planBadgeKey } from "@/lib/api-mappers";
import { getMe } from "@/lib/api-client";
import { syncUserLanguageCookies } from "@/lib/locale";
import { usePlans } from "@/hooks/use-plans";
import { resolveMineNbaAction } from "@/lib/nba-display";
import { LogOut, ChevronRight, LayoutDashboard, CreditCard, Globe, Languages, Wallet, Receipt } from "lucide-react";
import { NbaActionCard } from "@/components/nba/nba-action-card";
import { NbaActionCardSkeleton } from "@/components/nba/nba-action-card-skeleton";
import { LocaleSwitcher } from "@/components/locale/locale-switcher";
import { NotificationsRow } from "@/components/messages/notifications-row";
import { studioHref } from "@/lib/top-level-nav";

interface MinePageProps {
  params: { locale: string };
}

export default function MinePage({ params }: MinePageProps) {
  const t = useTranslations("mine");
  const tChat = useTranslations("chat");
  const tNav = useTranslations("nav");
  const tProfile = useTranslations("profile");
  const router = useRouter();
  const { locale } = params;
  const { user, logout, token, isLoggedIn } = useAuthStore();
  const { plan } = useBilling();
  const { nba: nbaResponse, isLoading: nbaLoading } = useNbaAction();
  const tCredits = useTranslations("credits");
  const { data: plans } = usePlans();
  // Only what this user can buy: until the list is in, credits, which everyone can buy.
  const sellsPlan = plans?.plans.some((p) => p.kind !== "pack") ?? false;

  const displayName = user?.displayName || "Guest User";
  const displayInitial = displayName[0]?.toUpperCase() || "?";
  // kazispace-ui Me 0.5 (KAZI-1750): the user number is shown once. A name that is the number (a new account's
  // name) or empty ⇒ one line, "ID {userNo}", in the name's place. ⛔ Never the internal id.
  const userNo = user?.userNo ?? null;
  const namedNumberOnly = !!userNo && [userNo, ""].includes((user?.displayName ?? "").trim());
  const badgeKey = planBadgeKey(plan);
  const ENGLISH_LEVELS = ["beginner", "intermediate", "advanced", "fluent"];
  const englishLevelValue =
    user?.englishLevel && ENGLISH_LEVELS.includes(user.englishLevel)
      ? tProfile(`englishLevels.${user.englishLevel}`)
      : undefined;

  useEffect(() => {
    if (!isLoggedIn || !token) return;
    getMe().then((res) => {
      if (res.success && res.data) {
        useAuthStore.getState().login(token, res.data);
        syncUserLanguageCookies(res.data);
      }
    });
  }, [isLoggedIn, token]);

  const handleLogout = () => {
    if (confirm(t("logoutConfirmContent"))) {
      logout();
      router.push(`/${locale}/login`);
    }
  };

  return (
    // Me is a top-level destination inside the workspace shell (kazispace-ui D2):
    // the icon rail / bottom tab bar replace the retired navy header + bottom nav.
    <div className="h-full overflow-y-auto bg-gray-bg">
      <div className="py-6 px-4 max-w-content mx-auto space-y-6">
        <h1 className="text-xl font-semibold text-workspace-text">{tNav("me")}</h1>
        {/* User Card — compact hero (~25% of prior stacked layout) */}
        <Card className="bg-gradient-to-br from-kazi-navy to-kazi-navy2 border-0">
          <CardContent className="px-4 py-2.5">
            <div className="flex items-center justify-between gap-2 text-xs leading-none mb-2">
              <Link
                href={`/${locale}/chat`}
                className="text-primary/90 hover:text-primary font-medium transition-colors shrink-0"
              >
                {tChat("backToClinic")}
              </Link>
              <Link
                href={`/${locale}/profile`}
                className="inline-flex items-center gap-0.5 text-white/50 hover:text-white/80 transition-colors shrink-0"
              >
                {t("editProfileTitle")}
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 shrink-0 rounded-full bg-gradient-to-br from-primary to-amber-500 flex items-center justify-center text-base font-bold text-white">
                {displayInitial}
              </div>
              <div className="min-w-0 flex-1">
                {namedNumberOnly ? (
                  <h2
                    className="text-base font-semibold text-white truncate leading-tight font-mono select-all"
                    data-testid="me-user-no"
                  >
                    {t("userNo", { userNo })}
                  </h2>
                ) : (
                  <>
                    <h2 className="text-base font-semibold text-white truncate leading-tight">
                      {displayName}
                    </h2>
                    {userNo ? (
                      // The user number, in one piece and selectable. No number ⇒ no line.
                      <p
                        className="text-xs text-white/70 mt-0.5 truncate font-mono select-all"
                        data-testid="me-user-no"
                      >
                        {t("userNo", { userNo })}
                      </p>
                    ) : null}
                  </>
                )}
                <p className="text-xs text-white/60 mt-0.5 truncate">{t(badgeKey)}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Studio is the first row of Me (kazispace-ui D36, Navigation 3.0): it is no longer a
            destination; it opens as a sub-screen, and its back link returns here. */}
        <MeLinkRow
          href={studioHref(locale)}
          icon={<LayoutDashboard className="w-5 h-5 text-workspace-secondary" />}
          label={tNav("studio")}
          testId="me-studio-row"
        />

        {isLoggedIn && nbaLoading ? (
          <NbaActionCardSkeleton />
        ) : isLoggedIn && nbaResponse?.next_best_action ? (
          <NbaActionCard
            locale={locale}
            action={resolveMineNbaAction(nbaResponse.next_best_action)}
          />
        ) : null}

        {/* "Upgrade" only for a user whose plan list has a plan besides the credit packs. */}
        <Link href={`/${locale}/subscription`}>
          <Button className="w-full py-6 text-lg font-semibold">
            {sellsPlan ? t("upgradeButton") : tCredits("buy")}
          </Button>
        </Link>

        {/* Me, grouped as kazispace-ui D23 sets out: profile, settings, payments,
            linked accounts, then sign out. */}
        <MeGroup title={t("profilePreferencesGroupTitle")}>
          <MeLinkRow
            href={`/${locale}/profile`}
            icon={<Languages className="w-5 h-5 text-workspace-secondary" />}
            label={tProfile("englishLevelLabel")}
            value={englishLevelValue}
          />
        </MeGroup>

        <MeGroup title={t("systemSettingsGroupTitle")}>
          <Card>
            <CardContent className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Globe className="w-5 h-5 text-workspace-secondary" />
                <span className="font-medium">{t("interfaceLanguageLabel")}</span>
              </div>
              <LocaleSwitcher locale={locale} />
            </CardContent>
          </Card>
          {/* KAZI-1603 (kazispace-ui Messages, Notification settings in Me): shown while Messages is
              available on the server. */}
          {isLoggedIn ? <NotificationsRow locale={locale} /> : null}
          {/* Last in Settings (D29): shows while the radio is switched on, whoever the user is. */}
          <ClearRadioDataRow authenticated={isLoggedIn} />
          {/* KAZI-1502 (kazispace-ui scenario-english.md, Practice records: Clearing): for every signed-in user,
              whether or not Scenario English is on, so anyone can remove what it kept. */}
          {isLoggedIn ? <ClearSceneRecords variant="row" /> : null}
          {/* KAZI-1737 (kazispace-ui easy-listening.md, Clearing from Me): after the other clear rows, for every
              signed-in user while Easy Listening is switched on. */}
          <ClearFunListeningRow authenticated={isLoggedIn} />
          {/* KAZI-1792 (kazispace-ui my-memory.md, Where it opens; Me 0.7 row 12): after the clear rows; hidden while
              memory is not available on the server. */}
          <MyMemoryRow locale={locale} authenticated={isLoggedIn} />
        </MeGroup>

        <MeGroup title={t("billingServicesGroupTitle")}>
          <MeLinkRow
            href={`/${locale}/ledger`}
            icon={<Wallet className="w-5 h-5 text-workspace-secondary" />}
            label={t("creditsLedgerLabel")}
          />
          <MeLinkRow
            href={`/${locale}/subscription`}
            icon={<CreditCard className="w-5 h-5 text-workspace-secondary" />}
            label={t("subscriptionPlansLabel")}
          />
          {/* KAZI-1650 (kazispace-ui plans-and-checkout, "Payments history"): the user's orders. */}
          <MeLinkRow
            href={`/${locale}/payments`}
            icon={<Receipt className="w-5 h-5 text-workspace-secondary" />}
            label={t("paymentsLabel")}
          />
        </MeGroup>

        {/* KAZI-1816 (kazispace-ui Me 0.9, row 13a): www.kazispace.cn only, after Payments, before Linked accounts. */}
        <WechatMiniRow authenticated={isLoggedIn} />

        <MeGroup title={t("linkedAccountsGroupTitle")}>
          <Card>
            <CardContent className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-5 h-5 text-teal flex items-center justify-center font-bold text-sm">&#x2708;</div>
                <span className="font-medium">{t("bindTelegramLabel")}</span>
              </div>
              <Badge variant="secondary">
                {t("tgUnlinked")}
              </Badge>
            </CardContent>
          </Card>
        </MeGroup>

        <button onClick={handleLogout} className="w-full">
          <Card className="hover:border-red-300 cursor-pointer transition-colors">
            <CardContent className="p-4 flex items-center gap-3 text-red-500">
              <LogOut className="w-5 h-5" />
              <span className="font-medium">{t("logoutLabel")}</span>
            </CardContent>
          </Card>
        </button>
      </div>
    </div>
  );
}

function MeGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="text-sm font-semibold text-workspace-secondary uppercase tracking-wide mb-3">
        {title}
      </h3>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

/** A settings row: label on the left, current value on the right (pattern "Me"). */
function MeLinkRow({
  href,
  icon,
  label,
  value,
  testId,
}: {
  href: string;
  icon: ReactNode;
  label: string;
  value?: string;
  testId?: string;
}) {
  return (
    <Link href={href} className="block" data-testid={testId}>
      <Card className="hover:border-primary cursor-pointer transition-colors">
        <CardContent className="p-4 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {icon}
            <span className="font-medium">{label}</span>
          </div>
          <div className="flex min-w-0 items-center gap-2 text-sm text-workspace-secondary">
            {value ? <span className="truncate">{value}</span> : null}
            <ChevronRight className="w-4 h-4 shrink-0" />
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
