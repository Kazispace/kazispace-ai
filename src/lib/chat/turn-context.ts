import { resolveActionLabel } from '@/lib/chat-envelope';
import { isTransportPayload } from '@/lib/action-payload';
import { isLatestTurn, revisionPrefill } from '@/lib/english-tutor/form';
import type { ChatNextAction } from '@/types/chat-envelope';

/**
 * Per-row state of a rendered chat turn, precomputed once per list render (KAZI-564).
 *
 * ❌ Former (`StrategySelectTurnContext`): it also carried the CV builder's historical
 * `strategy_select` choice. ✅ KAZI-1564: the CV builder is gone and that choice never renders.
 */
export type TurnContext = {
  /** The turn's next actions while still answerable (no user reply below it yet). */
  activeNextActions?: ChatNextAction[];
  /**
   * KAZI-1041: this row is the last message of the thread — the english_tutor
   * `meta.form` freeze rule (only the latest message's form is interactive).
   */
  latestTurn?: boolean;
  /** KAZI-1044: local prefill for the english_tutor revision editor (latest turn only). */
  etFormPrefill?: string;
};

type TurnMessage = {
  role: string;
  content: string;
  nextActions?: ChatNextAction[];
  assistantMeta?: Record<string, unknown> | null;
};

/** Pending CTAs are interactive only until the user replies below this turn. */
export function resolveActiveNextActions(
  messages: ReadonlyArray<{ role: string; nextActions?: ChatNextAction[] }>,
  messageIndex: number
): ChatNextAction[] | undefined {
  const actions = messages[messageIndex]?.nextActions;
  if (!actions?.length) return undefined;

  for (let i = messageIndex + 1; i < messages.length; i++) {
    if (messages[i].role === 'user') return undefined;
  }
  return actions;
}

export function resolveTurnContext(
  messages: ReadonlyArray<TurnMessage>,
  messageIndex: number
): TurnContext {
  return {
    activeNextActions: resolveActiveNextActions(messages, messageIndex),
    latestTurn: isLatestTurn(messages, messageIndex),
    etFormPrefill: revisionPrefill(messages, messageIndex),
  };
}

/** KAZI-564: precompute once per list render; do not resolve inside each row. */
export function mapTurnContexts(messages: ReadonlyArray<TurnMessage>): TurnContext[] {
  return messages.map((_, index) => resolveTurnContext(messages, index));
}

export function actionSelectFallbackLabel(locale: string): string {
  switch (locale) {
    case 'zh':
      return '已选择';
    case 'ru':
      return 'Выбрано';
    case 'kk':
      return 'Таңдалды';
    default:
      return 'Selected';
  }
}

/**
 * Map persisted transport-payload user rows (`__strategy:*`, `__task:*`, `__action:*`) back to
 * the human label from the preceding assistant `next_actions` (P2-5 history refresh).
 */
export function hydrateTransportPayloadUserLabels<
  T extends { role: string; content: string; nextActions?: ChatNextAction[] },
>(messages: T[], locale: string): T[] {
  const fallback = actionSelectFallbackLabel(locale);
  return messages.map((message, index) => {
    if (message.role !== 'user' || !isTransportPayload(message.content)) {
      return message;
    }

    const payload = message.content.trim();
    for (let i = index - 1; i >= 0; i--) {
      const prior = messages[i];
      if (!prior || prior.role !== 'assistant') continue;
      const match = prior.nextActions?.find(
        (action) => action.payload?.trim() === payload
      );
      if (match) {
        return { ...message, content: resolveActionLabel(match, locale) };
      }
      break;
    }
    return { ...message, content: fallback };
  });
}
