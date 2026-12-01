'use client';

import { MessageBubble } from '@/components/clinic/message-bubble';
import { ChatJobTeasers } from '@/components/clinic/chat-job-teasers';
import { MessageEnrichmentActions } from '@/components/clinic/message-enrichment-actions';
import type { ChatJobCard, ChatNextAction } from '@/types/chat-envelope';

interface AssistantTurnProps {
  content: string;
  locale: string;
  variant?: 'clinic' | 'agent';
  nextActions?: ChatNextAction[];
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
  cards,
  streamComplete = true,
  isStreaming,
  onNextAction,
  onJobCardClick,
  actionsDisabled,
}: AssistantTurnProps) {
  const jobCards = cards?.filter((c) => c.type === 'job') ?? [];
  const showNextActionRow =
    streamComplete &&
    !isStreaming &&
    (nextActions?.length ?? 0) > 0 &&
    onNextAction;
  const showCards = streamComplete && !isStreaming && jobCards.length > 0;

  return (
    // KAZI-1556 (Message bubble 0.5, D56/D57): the column spans the chat so the bubble's own 85% cap and centring
    // hold; job teasers keep their wider 92% row.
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
              actions={nextActions}
              locale={locale}
              onAction={onNextAction}
              disabled={actionsDisabled}
              placement="below"
            />
          </div>
        ) : null}
      </div>

      {showCards ? (
        <div className="w-full max-w-[92%] self-center">
          <ChatJobTeasers
            cards={jobCards}
            locale={locale}
            onCardClick={onJobCardClick}
          />
        </div>
      ) : null}
    </div>
  );
}
