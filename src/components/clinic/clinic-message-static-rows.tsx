'use client';

import {
  ClinicMessageRow,
  type ClinicMessageRowProps,
} from '@/components/clinic/clinic-message-row';
import type { TurnContext } from '@/lib/chat/turn-context';
import type { SpaceChatMessage } from '@/lib/spaces/turn';
import type { ChatMessage } from '@/types';

export type ClinicMessageListBodyProps = {
  /** See ClinicMessageRowProps.message — union covers isAgentMode's ChatMessage[] too. */
  messages: (SpaceChatMessage | ChatMessage)[];
  turnContexts: TurnContext[];
  isStreaming: boolean;
} & Omit<ClinicMessageRowProps, 'message' | 'turn' | 'isStreamingEmpty'>;

/** Shared map used by short threads and as the Virtuoso loading/failure fallback. */
export function StaticClinicMessageRows({
  messages,
  turnContexts,
  isStreaming,
  locale,
  isAgentMode,
  actionsDisabled,
  referralDisabled,
  onRetryById,
  onReferralAccept,
  onReferralDismiss,
  onSpaceNudgeAccept,
  onSpaceNudgeDismiss,
  onNextAction,
  onFocusComposer,
  onExamSelect,
  onEtFormSubmit,
}: ClinicMessageListBodyProps) {
  return (
    <>
      {messages.map((message, messageIndex) => (
        <ClinicMessageRow
          key={message.id}
          message={message}
          turn={turnContexts[messageIndex] ?? {}}
          locale={locale}
          isAgentMode={isAgentMode}
          isStreamingEmpty={isStreaming && message.content === ''}
          actionsDisabled={actionsDisabled}
          referralDisabled={referralDisabled}
          onRetryById={onRetryById}
          onReferralAccept={onReferralAccept}
          onReferralDismiss={onReferralDismiss}
          onSpaceNudgeAccept={onSpaceNudgeAccept}
          onSpaceNudgeDismiss={onSpaceNudgeDismiss}
          onNextAction={onNextAction}
          onFocusComposer={onFocusComposer}
          onExamSelect={onExamSelect}
          onEtFormSubmit={onEtFormSubmit}
        />
      ))}
    </>
  );
}
