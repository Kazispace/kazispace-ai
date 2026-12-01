'use client';

import { MessageBubble } from '@/components/clinic/message-bubble';
import { MessageEnrichmentActions } from '@/components/clinic/message-enrichment-actions';
import { englishOnlyNextActions } from '@/lib/english-only';
import type { ChatJobCard, ChatNextAction } from '@/types/chat-envelope';

interface AssistantTurnProps {
  content: string;
  locale: string;
  variant?: 'clinic' | 'agent';
  nextActions?: ChatNextAction[];
  /** KAZI-1560: job cards are no longer rendered; kept so callers need not change. */
  cards?: ChatJobCard[];
  streamComplete?: boolean;
  isStreaming?: boolean;
  onNextAction?: (action: ChatNextAction) => void;
  onJobCardClick?: (card: ChatJobCard) => void;
  actionsDisabled?: boolean;
}

/** §19 render order: bubble → CTAs → cards (workflow pinned separately via HubWorkflowStrip). */
export function AssistantTurn({
  content,
  locale,
  variant = 'agent',
  nextActions,
  streamComplete = true,
  isStreaming,
  onNextAction,
  actionsDisabled,
}: AssistantTurnProps) {
  // KAZI-1560: job teasers and job / CV / interview next actions are no longer rendered.
  const visibleNextActions = englishOnlyNextActions(nextActions);
  const showNextActionRow =
    streamComplete &&
    !isStreaming &&
    visibleNextActions.length > 0 &&
    onNextAction;

  return (
    // KAZI-1556 (Message bubble 0.5, D56/D57): the column spans the chat so the bubble's own 85% cap and centring
    // hold.
    <div className="flex w-full flex-col gap-2 self-center">
      <div className="flex w-full flex-col gap-2">
        <MessageBubble
          role="assistant"
          content={content}
          variant={variant}
          locale={locale}
          streamComplete={streamComplete}
          isStreaming={isStreaming}
        />

        {showNextActionRow ? (
          // Under the centred bubble, the same 85% wide (D57).
          <div className="w-full max-w-[85vw] self-center md:max-w-[85%]">
            <MessageEnrichmentActions
              actions={visibleNextActions}
              locale={locale}
              onAction={onNextAction}
              disabled={actionsDisabled}
              placement="below"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
