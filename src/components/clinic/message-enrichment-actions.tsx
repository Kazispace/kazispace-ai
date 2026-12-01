"use client";

import { ChatNextActions } from "@/components/clinic/chat-next-actions";
import { englishOnlyNextActions } from "@/lib/english-only";
import { cn } from "@/lib/utils";
import type { ChatNextAction } from "@/types/chat-envelope";

interface MessageEnrichmentActionsProps {
  actions?: ChatNextAction[];
  locale: string;
  onAction?: (action: ChatNextAction) => void;
  disabled?: boolean;
  /** `inline` = inside assistant bubble; `below` = stacked under bubble (Hub). */
  placement?: "inline" | "below";
  className?: string;
}

/**
 * A reply's next-action row.
 *
 * ❌ Former (KAZI-400): it also rendered the CV builder's `strategy_select` choice.
 * ✅ KAZI-1560 / KAZI-1564: job / CV / interview actions (and that choice) never render.
 */
export function MessageEnrichmentActions({
  actions,
  locale,
  onAction,
  disabled,
  placement = "inline",
  className,
}: MessageEnrichmentActionsProps) {
  const visible = englishOnlyNextActions(actions);
  if (visible.length === 0 || !onAction) return null;

  const row = (
    <ChatNextActions actions={visible} locale={locale} onAction={onAction} disabled={disabled} />
  );
  return placement === "below" ? <div className={cn("flex flex-col gap-2", className)}>{row}</div> : row;
}
