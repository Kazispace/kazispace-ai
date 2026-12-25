'use client';

import { memo, useCallback, useMemo } from 'react';

import { HistoryStubPlaceholder } from '@/components/chat/history-stub-placeholder';
import { answerLanguageSender } from '@/components/clinic/answer-language-choice';
import { MessageBubble } from '@/components/clinic/message-bubble';
import { isHistoryStub } from '@/lib/chat/history-window';
import type { TurnContext } from '@/lib/chat/turn-context';
import type { SpaceChatMessage } from '@/lib/spaces/turn';
import type { ChatNextAction } from '@/types/chat-envelope';
import type { ReplyFormSubmitHandler } from '@/lib/reply-form';
import type { ExamPickerOption } from '@/types/english-tutor-envelope';

export type SpaceMessageRowProps = {
  message: SpaceChatMessage;
  turn: TurnContext;
  locale: string;
  actionsDisabled: boolean;
  onRetryById: (messageId: string) => void;
  onNextAction: (action: ChatNextAction) => void;
  onFocusComposer: () => void;
  onExamSelect: (option: ExamPickerOption) => void;
  /** English tutor `meta.form` answers (KAZI-1041). */
  onEtFormSubmit: ReplyFormSubmitHandler;
};

function spaceMessageRowEqual(
  prev: SpaceMessageRowProps,
  next: SpaceMessageRowProps
): boolean {
  return (
    prev.message === next.message &&
    prev.turn.activeNextActions === next.turn.activeNextActions &&
    prev.locale === next.locale &&
    prev.actionsDisabled === next.actionsDisabled &&
    prev.onRetryById === next.onRetryById &&
    prev.onNextAction === next.onNextAction &&
    prev.onFocusComposer === next.onFocusComposer &&
    prev.onExamSelect === next.onExamSelect &&
    prev.onEtFormSubmit === next.onEtFormSubmit &&
    prev.turn.latestTurn === next.turn.latestTurn &&
    prev.turn.etFormPrefill === next.turn.etFormPrefill
  );
}

function SpaceMessageRowImpl({
  message,
  turn,
  locale,
  actionsDisabled,
  onRetryById,
  onNextAction,
  onFocusComposer,
  onExamSelect,
  onEtFormSubmit,
}: SpaceMessageRowProps) {
  const handleRetry = useCallback(() => {
    onRetryById(message.id);
  }, [message.id, onRetryById]);

  // KAZI-1772: the answer-language choice, latest look-up reply only.
  const handleAnswerLanguage = useMemo(
    () => answerLanguageSender(message, turn.latestTurn, onNextAction),
    [message, turn.latestTurn, onNextAction]
  );

  if (isHistoryStub(message)) {
    return <HistoryStubPlaceholder id={message.id} role={message.role} />;
  }

  return (
    <MessageBubble
      role={message.role}
      content={message.content}
      messageId={message.id}
      serverMessageId={message.serverMessageId}
      status={message.status}
      retryAt={message.retryAt}
      // KAZI-1516: a search reply's sources show in Spaces too (「来源 · N」), as in Clinic.
      citations={message.citations}
      nextActions={message.nextActions}
      assistantMeta={message.assistantMeta}
      customComponents={message.customComponents}
      locale={locale}
      variant="clinic"
      composerTarget="space"
      streamComplete
      onNextAction={
        turn.activeNextActions ? onNextAction : undefined
      }
      onFocusComposer={onFocusComposer}
      onExamSelect={onExamSelect}
      onEtFormSubmit={onEtFormSubmit}
      etFormActive={turn.latestTurn === true}
      onAnswerLanguage={handleAnswerLanguage}
      etFormPrefill={turn.etFormPrefill}
      actionsDisabled={actionsDisabled}
      onRetry={
        message.role === 'user' &&
        (message.status === 'failed' || message.status === 'queued')
          ? handleRetry
          : undefined
      }
    />
  );
}

/** Memoized Space thread row — neighbor updates must not rerender this bubble. */
export const SpaceMessageRow = memo(SpaceMessageRowImpl, spaceMessageRowEqual);

export { spaceMessageRowEqual };
