"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";

import { CommunityTab } from "@/components/messages/community-tab";
import { FeedbackTab } from "@/components/messages/feedback-tab";
import { SystemTab } from "@/components/messages/system-tab";
import { UnreadDot } from "@/components/messages/unread-dot";
import { useAuthReady } from "@/hooks/use-auth-ready";
import {
  MESSAGES_TABS,
  readMessagesTab,
  writeMessagesTab,
  type MessagesTab,
} from "@/lib/messages/routes";
import { unreadOf, useMessagesStore } from "@/lib/messages/store";
import { cn } from "@/lib/utils";

/**
 * Messages (KAZI-1603; kazispace-ui D62, `docs/patterns/messages.md`): three tabs at the top, System ·
 * Feedback · Community, each with its own list and its own unread dot.
 * ❌ Former (KAZI-1485, Messages 0.1): one list with two sections, My messages and Forum, and no tabs.
 *
 * System the first time, then the tab used last. The row stays while the content scrolls, and each tab
 * keeps its place while the user is in another: the three panels stay mounted and scroll on their own.
 *
 * The row's band is full width; its track lines up with the content column below it (it starts and ends where
 * the rows do), on a wide screen and on a phone (messages.md 0.9, Layout, KAZI-1618). ❌ Former (KAZI-1617):
 * the tabs themselves were full width on a phone, with no track.
 *
 * While Messages is switched off on the server (`404` from the summary) every tab shows its empty lines,
 * with no dot and no error (Data).
 */
export function MessagesPage({ locale }: { locale: string }) {
  const tNav = useTranslations("nav");
  const t = useTranslations("messages");
  const { ready, authenticated } = useAuthReady();
  const summary = useMessagesStore((s) => s.summary);
  const refreshSummary = useMessagesStore((s) => s.refreshSummary);
  const [tab, setTab] = useState<MessagesTab>("system");
  const tabRefs = useRef<
    Partial<Record<MessagesTab, HTMLButtonElement | null>>
  >({});

  // Read after mount, so server and client agree on the first paint.
  useEffect(() => setTab(readMessagesTab()), []);
  // The summary is asked for when Messages is opened (Data).
  useEffect(() => {
    if (ready && authenticated) void refreshSummary();
  }, [ready, authenticated, refreshSummary]);

  const choose = (next: MessagesTab) => {
    setTab(next);
    writeMessagesTab(next);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const at = MESSAGES_TABS.indexOf(tab);
    const to =
      event.key === "ArrowRight"
        ? MESSAGES_TABS[(at + 1) % MESSAGES_TABS.length]
        : event.key === "ArrowLeft"
          ? MESSAGES_TABS[
              (at + MESSAGES_TABS.length - 1) % MESSAGES_TABS.length
            ]
          : event.key === "Home"
            ? MESSAGES_TABS[0]
            : event.key === "End"
              ? MESSAGES_TABS[MESSAGES_TABS.length - 1]
              : null;
    if (!to) return;
    event.preventDefault();
    choose(to);
    tabRefs.current[to]?.focus();
  };

  return (
    <div
      className="flex h-full flex-col bg-workspace-bg"
      data-testid="messages-page"
    >
      <header className="shrink-0">
        <div className="mx-auto w-full max-w-content px-4 pb-3 pt-6">
          <h1 className="text-xl font-semibold text-workspace-text">
            {tNav("messages")}
          </h1>
        </div>
        {/*
          KAZI-1618 (kazispace-ui Messages 0.9 › Layout › Look, D63): the tab row takes Exam's switch look in
          Radio's colours (`radio.*` tokens, as ExamModeSwitch): the page gradient row, a surface track as wide
          as the content column, the selected tab on the accent gradient. The title above and the tabs' content
          keep the usual look. ❌ Former (D62, 0.2 to 0.8): a light row with a line under the selected tab.
        */}
        <div
          data-testid="messages-tab-row"
          className="bg-gradient-to-r from-radio-bg-top to-radio-bg-bottom py-2 rtl:bg-gradient-to-l"
        >
          <div className="mx-auto w-full max-w-content px-4">
            <div
              role="tablist"
              aria-label={t("tabs")}
              className="flex w-full rounded-full bg-radio-surface p-1"
            >
              {MESSAGES_TABS.map((id) => {
                const selected = id === tab;
                const unread = unreadOf(summary, id);
                const label = t(`tab.${id}`);
                return (
                  <button
                    key={id}
                    ref={(el) => {
                      tabRefs.current[id] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`messages-tab-${id}`}
                    aria-selected={selected}
                    aria-controls={`messages-panel-${id}`}
                    aria-label={
                      unread ? t("tabUnread", { tab: label }) : undefined
                    }
                    tabIndex={selected ? 0 : -1}
                    data-testid={`messages-tab-${id}`}
                    onClick={() => choose(id)}
                    onKeyDown={onKeyDown}
                    className={cn(
                      // One line, at least 44px tall; the selected tab differs by its fill and its weight.
                      "flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-1 text-sm transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-radio-ring",
                      selected
                        ? "bg-gradient-to-r from-radio-accent-start to-radio-accent-end font-semibold text-radio-on-accent shadow-sm rtl:bg-gradient-to-l"
                        : "font-medium text-radio-secondary hover:text-radio-text",
                    )}
                  >
                    {label}
                    {unread ? (
                      // The red alone is 2.48:1 on the track and ~1:1 on the accent; the white outline carries it.
                      <UnreadDot
                        testId={`messages-tab-dot-${id}`}
                        className="ring-2 ring-radio-on-accent"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </header>
      {MESSAGES_TABS.map((id) => (
        <div
          key={id}
          role="tabpanel"
          id={`messages-panel-${id}`}
          aria-labelledby={`messages-tab-${id}`}
          hidden={id !== tab}
          data-testid={`messages-panel-${id}`}
          className={cn(
            "min-h-0 flex-1 overflow-y-auto",
            id !== tab && "hidden",
          )}
        >
          <div className="mx-auto w-full max-w-content px-4 py-4">
            {id === "system" ? (
              <SystemTab locale={locale} />
            ) : id === "feedback" ? (
              <FeedbackTab locale={locale} active={tab === "feedback"} />
            ) : (
              <CommunityTab locale={locale} active={tab === "community"} />
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
