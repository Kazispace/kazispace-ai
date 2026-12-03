"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { BackLink } from "@/components/navigation/back-link";
import { Card, CardContent } from "@/components/ui/card";
import { getLedger } from "@/lib/api-client";
import type { LedgerEntry } from "@/types";

interface LedgerPageProps {
  params: { locale: string };
}

export default function LedgerPage({ params }: LedgerPageProps) {
  const t = useTranslations("ledger");
  const tNav = useTranslations("nav");
  const { locale } = params;
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    getLedger().then((res) => {
      if (res.success && res.data) {
        setEntries(res.data.entries);
      }
      setLoaded(true);
    });
  }, []);

  return (
    <div className="h-full overflow-y-auto bg-gray-50">
      <div className="px-4 pt-2 max-w-content mx-auto">
        <BackLink href={`/${locale}/mine`} label={tNav("me")} />
      </div>
      <div className="pt-2 pb-6 px-4 max-w-content mx-auto">
        <h1 className="text-2xl font-bold text-kazi-navy mb-6">{t("title")}</h1>
        {/* KAZI-1560: the CV-credit and interview-credit balances are gone (no CVs or mock
            interviews any more); the ledger entries stay. */}

        {!loaded ? (
          <p className="text-center text-gray-500 py-12">…</p>
        ) : entries.length > 0 ? (
          <div className="space-y-3">
            {entries.map((entry) => (
              <Card key={entry.id}>
                <CardContent className="p-4">
                  <div className="font-medium text-sm">{entry.description ?? entry.type}</div>
                  <div className="text-xs text-gray-500">{entry.createdAt}</div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <div className="text-center py-12 text-gray-500">
            <p className="font-medium text-kazi-navy">{t("comingSoon")}</p>
            <p className="text-sm mt-2">{t("emptyState")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
