'use client';

import { useLocale, useTranslations } from 'next-intl';

import { VoiceEnabledChatInput } from '@/components/chat/voice-enabled-chat-input';
import {
  StarterCapabilityToolbar,
  StarterExampleStrip,
  useStarterPromptsController,
} from '@/components/spaces/starter-prompts-bar';
import type { SpaceSendResult } from '@/hooks/use-space-turn';
import { ENGLISH_SPACE_TEMPLATE_ID } from '@/lib/spaces/routes';
import { usePersonalStarters } from '@/lib/spaces/starter-prompts/personal';
import type { SpaceDetail } from '@/types/spaces';

export interface SpaceComposerWithStarterProps {
  space: SpaceDetail;
  muted: boolean;
  sendMessage: (text: string) => Promise<SpaceSendResult>;
  isSending: boolean;
  spaceSessionReady: boolean;
  hasUserMessage: boolean;
  /** False when keep-alive hides this Space; a hidden Space never takes Exam's insert. */
  active?: boolean;
}

/**
 * Doubao-style Space footer:
 * - Column width matches chat messages (`max-w-content`, kazispace-ui D60)
 * - Compact examples above composer
 * - Capability chips inside the composer card
 */
export function SpaceComposerWithStarter({
  space,
  muted,
  sendMessage,
  isSending,
  spaceSessionReady,
  hasUserMessage,
  active = true,
}: SpaceComposerWithStarterProps) {
  const t = useTranslations('spaces');
  const inputDisabled = muted || isSending || !spaceSessionReady;
  const starter = useStarterPromptsController(
    space.id,
    space.template_id,
    hasUserMessage
  );
  // KAZI-1774: this user's examples for this space (static ones until / unless they arrive in time).
  const locale = useLocale();
  const personal = usePersonalStarters(space.id, locale, starter != null);
  const personalItems = personal.status === 'settled' ? personal.items : null;
  const showStrip = Boolean(starter?.hydrated) && personal.status === 'settled';

  return (
    <div className="bg-gray-bg px-4 pb-3 pt-2">
      <div className="mx-auto flex w-full max-w-content flex-col gap-2">
        {starter && showStrip ? (
          <StarterExampleStrip
            cfg={starter.cfg}
            personal={personalItems}
            panelId={starter.panelId}
            collapsed={starter.examplesCollapsed}
            disabled={inputDisabled}
            onToggleCollapsed={starter.setExamplesCollapsed}
            onSendExample={(text) => void sendMessage(text)}
          />
        ) : null}

        <VoiceEnabledChatInput
          onSend={(text) => void sendMessage(text)}
          contextModule={`space:${space.id}`}
          composerTarget="space"
          // The English Space is Exam: it also takes Studio's Get started text (KAZI-1485), but
          // only while it is the Space on screen, so an older English Space kept alive in the
          // background cannot take it off-screen (#313 review).
          alsoAcceptsTarget={
            active && space.template_id === ENGLISH_SPACE_TEMPLATE_ID ? 'exam' : undefined
          }
          disabled={inputDisabled}
          placeholder={muted ? t('composerMuted') : t('composerPlaceholder')}
          suggestion={!muted && showStrip ? personalItems?.[0]?.text ?? null : null}
          showAttachButton
          variant="card"
          toolbar={
            starter?.hydrated ? (
              <StarterCapabilityToolbar
                cfg={starter.cfg}
                disabled={inputDisabled}
              />
            ) : null
          }
        />
      </div>
    </div>
  );
}
