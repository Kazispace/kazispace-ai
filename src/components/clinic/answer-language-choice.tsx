"use client";

/**
 * KAZI-1772 (kazispace-ui Chat reply 0.1.11 "Answer language"): `English` · `中文` at the top of the latest look-up
 * reply. The highlight is the saved `preferences.search.answer_language` (English when unset), not the language
 * this reply happens to be in.
 *
 * Tapping the other option saves it first; once saved, a fixed sentence is sent as the user and the server answers
 * the latest question again in that language. The sentences are never translated: the server recognises them as
 * written. A failed save puts the highlight back, says so, and sends nothing.
 *
 * Signed out ⇒ nothing (there is no account to save to).
 */
import { useState } from "react";
import { useTranslations } from "next-intl";

import { setUserInfo } from "@/lib/auth";
import { isSearchCapability } from "@/lib/clinic/search-capability";
import { saveSearchPrefs } from "@/lib/search-prefs";
import { useAuthStore, useUIStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import type { ChatNextAction, SearchAnswerLanguage, SearchPrefs } from "@/types";

/** What each option sends as the user. Fixed strings: the server matches them exactly (design §4.3). */
export const ANSWER_LANGUAGE_SENTENCES: Record<SearchAnswerLanguage, string> = {
  zh: "用中文返回结果",
  en: "Answer in English",
};

/**
 * The row's sender for one message: set only on the latest turn of a look-up reply (capability from the message,
 * else its intent, as the spec reads it). It sends through the row's next-action path, which sends a payload as
 * the user's own text.
 */
export function answerLanguageSender(
  message: { role: string; capabilityId?: string; intent?: string },
  latestTurn: boolean | undefined,
  onNextAction: (action: ChatNextAction) => void
): ((sentence: string) => void) | undefined {
  if (!latestTurn || message.role !== "assistant") return undefined;
  if (!isSearchCapability(message.capabilityId) && !isSearchCapability(message.intent)) return undefined;
  return (sentence) => onNextAction({ type: ANSWER_LANGUAGE_ACTION, payload: sentence });
}

/** Not a server action type: only names the local send (no path, not an action select ⇒ the payload is sent as text). */
export const ANSWER_LANGUAGE_ACTION = "answer_language";

const DEFAULT_PREFS: SearchPrefs = { deep: true, answerLanguage: null };
const OPTIONS: SearchAnswerLanguage[] = ["en", "zh"];

export function AnswerLanguageChoice({
  disabled,
  onChoose,
}: {
  disabled?: boolean;
  /** Sends the sentence as the user's message. */
  onChoose: (sentence: string) => void;
}) {
  const t = useTranslations("chat.answerLanguage");
  const showToast = useUIStore((s) => s.showToast);
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const [saving, setSaving] = useState(false);

  if (!isLoggedIn || !user) return null;

  const prefs = user.searchPrefs ?? DEFAULT_PREFS;
  const current: SearchAnswerLanguage = prefs.answerLanguage ?? "en";
  const locked = disabled || saving;

  const choose = async (code: SearchAnswerLanguage) => {
    if (locked || code === current) return;
    const before = prefs;
    setSaving(true);
    updateUser({ searchPrefs: { ...prefs, answerLanguage: code } });
    const res = await saveSearchPrefs({ answer_language: code }, user.preferencesUpdatedAt);
    setSaving(false);
    if (res.success && res.data) {
      updateUser(res.data);
      setUserInfo({ ...user, ...res.data });
      onChoose(ANSWER_LANGUAGE_SENTENCES[code]);
    } else {
      updateUser({ searchPrefs: before });
      showToast(t("failed"), "error");
    }
  };

  return (
    <div
      role="group"
      aria-label={t("label")}
      data-testid="answer-language-choice"
      className="mb-2 flex w-fit overflow-hidden rounded-full border border-gray-200 text-xs"
    >
      {OPTIONS.map((code) => (
        <button
          key={code}
          type="button"
          aria-pressed={current === code}
          disabled={locked}
          data-testid={`answer-language-${code}`}
          onClick={() => void choose(code)}
          className={cn(
            "px-2.5 py-0.5 transition-colors disabled:opacity-60",
            current === code ? "bg-primary text-white" : "text-workspace-secondary hover:text-foreground"
          )}
        >
          {t(code)}
        </button>
      ))}
    </div>
  );
}
