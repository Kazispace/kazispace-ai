'use client';

import {
  SpaceMessageRow,
  type SpaceMessageRowProps,
} from '@/components/spaces/space-message-row';
import type { SpaceChatMessage } from '@/lib/spaces/turn';
import type { TurnContext } from '@/lib/chat/turn-context';

export type SpaceMessageListBodyProps = {
  messages: SpaceChatMessage[];
  turnContexts: TurnContext[];
} & Omit<SpaceMessageRowProps, 'message' | 'turn'>;

/** Shared map used by short threads and as the Virtuoso loading/failure fallback. */
export function StaticSpaceMessageRows({
  messages,
  turnContexts,
  locale,
  actionsDisabled,
  onRetryById,
  onNextAction,
  onFocusComposer,
  onExamSelect,
  onEtFormSubmit,
}: SpaceMessageListBodyProps) {
  return (
    <>
      {messages.map((message, messageIndex) => (
        <SpaceMessageRow
          key={message.id}
          message={message}
          turn={turnContexts[messageIndex] ?? {}}
          locale={locale}
          actionsDisabled={actionsDisabled}
          onRetryById={onRetryById}
          onNextAction={onNextAction}
          onFocusComposer={onFocusComposer}
          onExamSelect={onExamSelect}
          onEtFormSubmit={onEtFormSubmit}
        />
      ))}
    </>
  );
}
