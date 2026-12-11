"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { BackLink } from "@/components/navigation/back-link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FileText } from "lucide-react";
import Link from "next/link";
import { useBilling } from "@/hooks/use-billing";

interface CreditsPageProps {
  params: { locale: string };
}

export default function CreditsPage({ params }: CreditsPageProps) {
  const t = useTranslations("credits");
  const tNav = useTranslations("nav");
  const { locale } = params;
  const { balance, isLoading, error } = useBilling();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  // `cvCredits` is the account's whole balance (api-mappers); the old interview-credit bucket is no
  // longer shown on its own (KAZI-1564).
  const total = balance?.cvCredits ?? 0;

  return (
    <div className="h-full overflow-y-auto bg-gray-50">
      <div className="px-4 pt-2 max-w-content mx-auto">
        <BackLink href={`/${locale}/mine`} label={tNav("me")} />
      </div>
      <div className="pt-2 pb-6 px-4 max-w-content mx-auto">
        <h1 className="text-2xl font-bold text-kazi-navy mb-6">{t("title")}</h1>

        {!mounted || isLoading ? (
          <p className="text-center text-gray-500 py-12">{t("loading")}</p>
        ) : error ? (
          <p className="text-center text-red-500 py-12">{t("loadError")}</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 mb-8">
            <Card>
              <CardContent className="p-6 text-center">
                <FileText className="w-8 h-8 text-primary mx-auto mb-3" />
                <div className="text-4xl font-extrabold text-kazi-navy">{total}</div>
                <div className="text-sm text-gray-500 mt-1">{t("totalCredits")}</div>
              </CardContent>
            </Card>
          </div>
        )}

        <Link href={`/${locale}/subscription?first=pack`}>
          <Button className="w-full py-6">{t("buyCredits")}</Button>
        </Link>
      </div>
    </div>
  );
}
