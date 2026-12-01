"use client";

import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { resolveActionLabel } from "@/lib/chat-envelope";
import type { ChatNextAction } from "@/types/chat-envelope";
import { cn } from "@/lib/utils";

interface ChatNextActionsProps {
  actions: ChatNextAction[];
  locale: string;
  onAction: (action: ChatNextAction) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Action types with a fallback label (`chat.actions.*`) when the server sends none.
 * ❌ Former: also the job / CV / interview types; KAZI-1560 stopped rendering them and
 * KAZI-1564 removed their labels.
 */
const KNOWN_ACTION_TYPES = [
  'upgrade_pro',
  'return_to_clinic',
  'english_tutor',
  'complete_profile',
  'unlock_pro',
] as const;

type KnownActionType = (typeof KNOWN_ACTION_TYPES)[number];

export function ChatNextActions({
  actions,
  locale,
  onAction,
  disabled,
  className,
}: ChatNextActionsProps) {
  const t = useTranslations("chat");

  if (actions.length === 0) return null;

  const labelFor = (action: ChatNextAction) =>
    resolveActionLabel(action, locale, (type) => {
      if ((KNOWN_ACTION_TYPES as readonly string[]).includes(type)) {
        return t(`actions.${type as KnownActionType}`);
      }
      return undefined;
    });

  return (
    <div
      className={cn(
        "mt-3 flex flex-col gap-2 border-t border-gray-200/80 pt-3",
        className
      )}
    >
      {actions.map((action, index) => (
        <Button
          key={`${action.type}-${index}`}
          type="button"
          variant={index === 0 ? "default" : "secondary"}
          className="w-full"
          onClick={() => onAction(action)}
          disabled={disabled}
        >
          {labelFor(action)}
        </Button>
      ))}
    </div>
  );
}
