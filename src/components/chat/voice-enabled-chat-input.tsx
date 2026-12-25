'use client';

import type { ReactNode } from 'react';

import { ChatInput } from '@/components/chat/chat-input';
import { useVoiceToChat } from '@/hooks/use-voice-to-chat';
import type { ComposerInsertTarget } from '@/lib/store';

/** Mirrors ChatInput `onSend` (single optional File attachment, not File[]). */
type ChatSendHandler = (message: string, attachment?: File) => void;

interface VoiceEnabledChatInputProps {
  onSend: ChatSendHandler;
  disabled?: boolean;
  placeholder?: string;
  onOpenAgents?: () => void;
  showAgentButton?: boolean;
  showAttachButton?: boolean;
  isUploading?: boolean;
  /** Optional gate before ASR (e.g. login redirect). */
  beforeTranscribe?: () => boolean | Promise<boolean>;
  /** POST /inputs `context_module` (e.g. `clinic`, `space:{id}`). */
  contextModule?: string;
  /** Quote insert routing — clinic vs space (PR #126 P2). */
  composerTarget?: ComposerInsertTarget;
  /** A second target this composer also consumes (the English Space: `exam`). */
  alsoAcceptsTarget?: ComposerInsertTarget;
  /** Keep the unsent text when the composer unmounts (main chat only). */
  keepDraft?: boolean;
  variant?: 'bar' | 'card';
  toolbar?: ReactNode;
  /** KAZI-1774: the empty input's grey suggestion; Tab fills it (see ChatInput). */
  suggestion?: string | null;
}

/**
 * ChatInput with mic → /inputs ASR → text chat (KAZI-215 方案 B).
 * Mock-interview long-form audio must not use this path.
 */
export function VoiceEnabledChatInput({
  onSend,
  beforeTranscribe,
  contextModule,
  composerTarget,
  ...rest
}: VoiceEnabledChatInputProps) {
  const { handleSendAudio, isTranscribing } = useVoiceToChat({
    onSendText: (text) => onSend(text),
    beforeTranscribe,
    contextModule,
  });

  return (
    <ChatInput
      {...rest}
      onSend={onSend}
      onSendAudio={handleSendAudio}
      isTranscribing={isTranscribing}
      showMicButton
      composerTarget={composerTarget}
    />
  );
}
