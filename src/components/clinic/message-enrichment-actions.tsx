"use client";

import { ChatNextActions } from "@/components/clinic/chat-next-actions";
import { StrategySelectActions } from "@/components/clinic/strategy-select-actions";
import { partitionNextActions } from "@/lib/strategy-select";
import { englishOnlyNextActions } from "@/lib/english-only";
import { cn } from "@/lib/utils";
import type { ChatNextAction } from "@/types/chat-envelope";

interface MessageEnrichmentActionsProps {
  actions?: ChatNextAction[];
  locale: string;
  onAction?: (action: ChatNextAction) => void;
  disabled?: boolean;
  /** Historical strategy_select — read-only with prior selection highlighted. */
  selectedStrategyPayload?: string | null;
  /** `inline` = inside assistant bubble; `below` = stacked under bubble (Hub). */
  placement?: "inline" | "below";
  className?: string;
}

/** Shared strategy_select + generic CTA split (KAZI-400 review P2-3). */
export function MessageEnrichmentActions({
  actions,
  locale,
  onAction,
  disabled,
  selectedStrategyPayload,
  placement = "inline",
  className,
}: MessageEnrichmentActionsProps) {
  // KAZI-1560: job / CV / interview actions (and the CV strategy choice) never render.
  const { strategyActions, genericActions } = partitionNextActions(englishOnlyNextActions(actions));
  const strategyReadOnly = strategyActions.length > 0 && !onAction;
  const showStrategy = strategyActions.length > 0;
  const showGeneric = genericActions.length > 0 && Boolean(onAction);

  if (!showStrategy && !showGeneric) return null;

  const strategyBlock = showStrategy ? (
    <StrategySelectActions
      actions={strategyActions}
      locale={locale}
      onAction={onAction}
      disabled={disabled}
      readOnly={strategyReadOnly}
      selectedPayload={selectedStrategyPayload}
      placement={placement}
    />
  ) : null;

  const genericBlock = showGeneric && onAction ? (
    <ChatNextActions
      actions={genericActions}
      locale={locale}
      onAction={onAction}
      disabled={disabled}
      className={placement === "below" && showStrategy ? "mt-0 border-t-0 pt-0" : undefined}
    />
  ) : null;

  if (placement === "below") {
    return (
      <div className={cn("flex flex-col gap-2", className)}>
        {strategyBlock}
        {genericBlock}
      </div>
    );
  }

  return (
    <>
      {strategyBlock}
      {genericBlock}
    </>
  );
}
