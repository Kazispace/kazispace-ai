"use client";

/**
 * KAZI-1691 (design kazi-search-cap-defaults-v1.0.md §4): two composer controls.
 *
 * - Deep Search: on by default. Off ⇒ searches answer short (an explicit ask still goes deep). The hint quotes
 *   only phrases on the backend's `router._EXPLICIT_RESEARCH_MARKERS` (「帮我深入研究」 / "deep research"); that list
 *   has no Russian marker, so ru quotes the English one (kazispace-ai #379 review).
 * - ❌ Former: an EN / 中 answer-language switch sat here too. ✅ KAZI-1772 (kazispace-ui Chat reply 0.1.11): it moved
 *   to the top of the latest look-up reply (`AnswerLanguageChoice`), which also asks again in the new language.
 *
 * Saved per user (`preferences.search`), so it only shows when logged in.
 * A failed save puts the control back and says so.
 */
import { useState } from "react";
import { Telescope } from "lucide-react";
import { useTranslations } from "next-intl";

import { setUserInfo } from "@/lib/auth";
import { saveSearchPrefs, type SearchPrefsPatch } from "@/lib/search-prefs";
import { useAuthStore, useUIStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import type { SearchPrefs } from "@/types";

const DEFAULT_PREFS: SearchPrefs = { deep: true, answerLanguage: null };

export function SearchPrefsToggles({ disabled }: { disabled?: boolean }) {
  const t = useTranslations("chat");
  const showToast = useUIStore((s) => s.showToast);
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const [saving, setSaving] = useState(false);

  if (!isLoggedIn || !user) return null;

  const prefs = user.searchPrefs ?? DEFAULT_PREFS;

  const save = async (next: SearchPrefs, patch: SearchPrefsPatch) => {
    if (saving) return;
    const before = prefs;
    setSaving(true);
    updateUser({ searchPrefs: next });
    const res = await saveSearchPrefs(patch, user.preferencesUpdatedAt);
    setSaving(false);
    if (res.success && res.data) {
      updateUser(res.data);
      setUserInfo({ ...user, ...res.data });
      // Touch browsers never show `title`: say once what the switch now does — for Deep off, that is the only
      // place a phone user learns how to still get a deep answer (kazispace-ai #379 review B).
      if (patch.deep !== undefined) showToast(t(patch.deep ? "deepSearchOnHint" : "deepSearchOffHint"), "info");
    } else {
      updateUser({ searchPrefs: before });
      showToast(t("searchPrefsSaveFailed"), "error");
    }
  };

  const locked = disabled || saving;

  return (
    <div className="flex shrink-0 items-center gap-2" data-testid="search-prefs-toggles">
      <button
        type="button"
        role="switch"
        aria-checked={prefs.deep}
        aria-label={t("deepSearch")}
        title={prefs.deep ? t("deepSearchOnHint") : t("deepSearchOffHint")}
        disabled={locked}
        data-testid="search-deep-toggle"
        onClick={() => void save({ ...prefs, deep: !prefs.deep }, { deep: !prefs.deep })}
        className={cn(
          "flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors disabled:opacity-60",
          prefs.deep
            ? "border-primary bg-primary/10 text-primary"
            : "border-gray-200 text-workspace-secondary hover:text-foreground"
        )}
      >
        <Telescope className="h-3.5 w-3.5" aria-hidden />
        {/* Icon only below `sm:` so the narrow toolbar row keeps room; `aria-label` names it. */}
        <span className="hidden sm:inline">{t("deepSearch")}</span>
      </button>
    </div>
  );
}
