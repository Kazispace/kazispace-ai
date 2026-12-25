"use client";

import { useOnlineStatus } from "@/hooks/use-online-status";
import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertCircle, Bot, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { AGENT_NAME } from "@/lib/constants";
import { AnswerLanguageChoice } from "./answer-language-choice";
import { CitationList } from "./citation-list";
import { MessageEnrichmentActions } from "./message-enrichment-actions";
import { englishOnlyNextActions, isRetiredIntent } from "@/lib/english-only";
import { isListedAgent } from "@/lib/agents/registry";
import { MarkdownContent } from "./markdown-content";
import { MessageActions } from "./message-actions";
import { ReferralPrompt } from "./referral-prompt";
import { SpaceNudgePrompt } from "./space-nudge-prompt";
import { SearchCapabilityChip } from "./search-capability-chip";
import { EnglishTutorEnvelopeBlocks } from "@/components/english/envelope/english-tutor-envelope-blocks";
import { EtFormBlock } from "@/components/english/envelope/et-form-block";
import {
  stripMarkdownSourcesSection,
  type CitationItem,
} from "@/lib/clinic/citation-list";
import { isLowConfidenceMeta } from "@/lib/english-tutor/custom-components";
import { buildEtFormCancel, parseEtForm } from "@/lib/english-tutor/form";
import type { ReplyFormSubmitHandler } from "@/lib/reply-form";
import {
  isSearchCapability,
  type SearchCapabilityId,
} from "@/lib/clinic/search-capability";
import type { ComposerInsertTarget } from "@/lib/store";
import { isPlaceholderReply } from "@/lib/spaces/turn";
import { secondsUntil } from "@/lib/chat/connectivity";
import type { SpaceNudgePayload } from "@/lib/spaces/space-nudge";
import type { ChatNextAction, ReferralPayload } from "@/types";
import type { EnglishTutorEnvelopeComponent, ExamPickerOption } from "@/types/english-tutor-envelope";

interface MessageBubbleProps {
  role: "user" | "assistant";
  content: string;
  /** Local / display message id. */
  messageId?: string;
  /** Persisted chat_messages.id for feedback API (KAZI-254). */
  serverMessageId?: string;
  /** Agent Hub: hide thumbs until OQ-1 (surface:agent). */
  feedbackEnabled?: boolean;
  name?: string;
  intent?: string;
  isStreaming?: boolean;
  variant?: "clinic" | "agent";
  surface?: "default" | "workspace";
  status?: "sending" | "sent" | "failed" | "queued";
  /** Busy (LLM_BUSY): epoch ms when "Try again" becomes active. */
  retryAt?: number;
  referral?: ReferralPayload;
  spaceNudge?: SpaceNudgePayload;
  nextActions?: ChatNextAction[];
  assistantMeta?: Record<string, unknown>;
  citations?: CitationItem[];
  customComponents?: EnglishTutorEnvelopeComponent[];
  capabilityId?: SearchCapabilityId;
  playbookId?: string | null;
  /** Waiting-copy hint while placeholder is empty (KAZI-233). */
  pendingCapability?: "web_search" | "research";
  /** Quote insert target for MessageActions (clinic vs space). */
  composerTarget?: ComposerInsertTarget;
  locale?: string;
  streamComplete?: boolean;
  agentEmoji?: string;
  agentName?: string;
  onRetry?: () => void;
  onReferralAccept?: () => void;
  onReferralDismiss?: () => void;
  onSpaceNudgeAccept?: () => void;
  onSpaceNudgeDismiss?: () => void;
  onNextAction?: (action: ChatNextAction) => void;
  onFocusComposer?: () => void;
  onExamSelect?: (option: ExamPickerOption) => void;
  /**
   * KAZI-1041: an english_tutor `meta.form` answer → chat send with form meta.
   * ❌ Former (KAZI-1145): the CV builder's forms used it too; KAZI-1564 removed them, so an
   * old CV form (`cv:` form id) renders nothing and the reply shows its text only.
   */
  onEtFormSubmit?: ReplyFormSubmitHandler;
  /** KAZI-1041 freeze rule: true only on the latest message. */
  etFormActive?: boolean;
  /** KAZI-1044: local prefill for the revision editor (previous user message). */
  etFormPrefill?: string;
  referralDisabled?: boolean;
  actionsDisabled?: boolean;
  /**
   * KAZI-1772: sends the answer-language sentence as the user. Rows pass it only on the latest turn, and only when
   * that turn is a look-up reply (`answerLanguageSender`); the choice shows when it is set (kazispace-ui Chat reply
   * 0.1.11).
   */
  onAnswerLanguage?: (sentence: string) => void;
}

export function MessageBubble({
  role,
  content,
  messageId,
  serverMessageId,
  feedbackEnabled = true,
  name,
  intent,
  isStreaming,
  variant = "clinic",
  surface = "default",
  status,
  retryAt,
  referral,
  spaceNudge,
  nextActions,
  assistantMeta,
  citations,
  customComponents,
  capabilityId,
  playbookId,
  pendingCapability,
  composerTarget,
  locale = "en",
  streamComplete = true,
  agentEmoji,
  agentName,
  onRetry,
  onReferralAccept,
  onReferralDismiss,
  onSpaceNudgeAccept,
  onSpaceNudgeDismiss,
  onNextAction,
  onFocusComposer,
  onExamSelect,
  onEtFormSubmit,
  etFormActive = false,
  etFormPrefill,
  referralDisabled,
  actionsDisabled,
  onAnswerLanguage,
}: MessageBubbleProps) {
  const t = useTranslations("chat");
  const tForm = useTranslations("english.form");
  const isUser = role === "user";
  const isFailed = isUser && status === "failed";
  const isQueued = isUser && status === "queued";
  const displayName = name ?? (isUser ? undefined : AGENT_NAME);
  const showReferral =
    !isUser &&
    referral &&
    !referral.dismissed &&
    // KAZI-1560: never offer a hand-off to a retired job / CV / interview agent.
    isListedAgent(referral.agentId) &&
    onReferralAccept &&
    onReferralDismiss;
  const showSpaceNudge =
    !isUser &&
    spaceNudge &&
    !spaceNudge.dismissed &&
    onSpaceNudgeAccept &&
    onSpaceNudgeDismiss;
  const showEnrichment =
    !isUser && streamComplete && !isStreaming;
  // KAZI-1560: job teasers and job / CV / interview next actions are no longer rendered.
  const visibleNextActions = englishOnlyNextActions(nextActions);
  const showNextActionRow =
    showEnrichment && visibleNextActions.length > 0 && Boolean(onNextAction);
  const showCitations = showEnrichment && (citations?.length ?? 0) > 0;
  const lowConfidence = showEnrichment && isLowConfidenceMeta(assistantMeta);
  const showEnglishTutorBlocks =
    showEnrichment &&
    ((customComponents?.length ?? 0) > 0 || lowConfidence);
  const etForm = useMemo(
    () => (isUser ? null : parseEtForm(assistantMeta)),
    [isUser, assistantMeta]
  );
  const showEtForm = showEnrichment && etForm !== null;
  const showMessageActions =
    showEnrichment &&
    Boolean(content?.trim()) &&
    !isUser &&
    Boolean(composerTarget);
  const isWorkspace = surface === "workspace";
  const isWebSearchShortAnswer = capabilityId === "web_search";
  const isLongFormAssistant =
    !isUser &&
    (capabilityId === "research" ||
      pendingCapability === "research" ||
      (citations?.length ?? 0) > 0);
  const showCapabilityChip =
    !isUser && showEnrichment && isSearchCapability(capabilityId);
  // Search intents use the capability chip when resolved; keep the raw intent
  // badge only for non-search intents (or history rows without capabilityId).
  const intentCoveredByCapabilityChip =
    showCapabilityChip && isSearchCapability(intent);
  const showIntentBadge =
    !isUser &&
    Boolean(intent) &&
    intent !== "CHITCHAT" &&
    !intent!.startsWith("REFERRAL_") &&
    !isRetiredIntent(intent) &&
    !intentCoveredByCapabilityChip;
  // Shown (disabled) while the text is still being revealed, so it does not push the text down when the reveal ends
  // (Chat reply 0.1.11: "While a reply is being made … the options cannot be tapped"; wechat#70 review P3).
  const showAnswerLanguage = !isUser && Boolean(onAnswerLanguage) && Boolean(content?.trim());
  const markdownContent =
    showCitations && content
      ? stripMarkdownSourcesSection(content)
      : content;

  // KAZI-1137: one search class, so one waiting line; depth is not shown.
  const processingLabel = pendingCapability
    ? t("processingSearch")
    : t("processing");

  const renderAssistantContent = () => {
    // Empty or BE placeholder ("…") while waiting — show Processing… (KAZI-186).
    // Waiting for full HTTP reply — Processing only (KAZI-561).
    // Do not typewriter a complete string; BE is not token-streaming.
    if (
      !isUser &&
      (isStreaming || !streamComplete) &&
      isPlaceholderReply(content ?? "")
    ) {
      return <WaitingIndicator label={processingLabel} />;
    }

    if (!isUser && content) {
      return <MarkdownContent content={markdownContent} />;
    }

    return <span className="whitespace-pre-wrap">{content}</span>;
  };

  return (
    <div
      className={cn(
        "flex flex-col gap-2 animate-fade-up min-w-0",
        // KAZI-1556 (kazispace-ui Message bubble 0.5, D56/D57): on a phone a bubble is at most 85% of the screen width
        // (85vw; a share of the padded column would be less of the screen); from 768px, 85% of the conversation
        // column. The user's sits on the right. An assistant or specialist row spans the column: its sender line
        // sits at the column's left edge and its bubble is centred on its own (D57).
        isUser ? "max-w-[85vw] md:max-w-[85%] self-end" : "w-full self-stretch"
      )}
      data-testid="message-bubble-row"
      data-align={isUser ? "end" : "center"}
    >
      <div className={cn("flex min-w-0", !isUser && "w-full")}>
        <div className={cn("flex flex-col gap-1 min-w-0", !isUser && "w-full")}>
          {/* D56: the sender's avatar sits on the name line above the bubble; the user's bubble has none. */}
          {!isUser && (
            <span className="flex items-center gap-2 px-1" data-testid="message-bubble-sender">
              <span
                className={cn(
                  "w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0",
                  isWorkspace ? "bg-workspace-active text-primary" : "bg-blue-100 text-primary"
                )}
              >
                <Bot className="h-3.5 w-3.5 text-primary" strokeWidth={2.25} aria-hidden />
              </span>
              {displayName ? (
                <span
                  className={cn(
                    "text-xs font-medium",
                    isWorkspace ? "text-workspace-muted" : "text-muted-foreground"
                  )}
                >
                  {displayName}
                </span>
              ) : null}
            </span>
          )}
          {/* D57: the reply column (85% wide) is centred; inside it the bubble and what belongs to it start at the
              column's left edge, so a short reply lines up with a long one instead of floating to the middle. */}
          <div
            className={cn(
              "flex flex-col gap-1 min-w-0",
              !isUser && "self-center w-full max-w-[85vw] md:max-w-[85%] items-start"
            )}
            data-testid="message-bubble-body"
          >
            <div
              className={cn(
                "px-4 py-3 rounded-bubble text-[15px] leading-relaxed break-words",
                isUser ? "font-medium" : "font-normal",
                // web_search short-answer: denser body only. CitationList keeps its own
                // text-sm; research keeps default Markdown long-form spacing (KAZI-225).
                isWebSearchShortAnswer && "text-[14px] leading-snug",
                !isUser &&
                  isLongFormAssistant &&
                  !isWorkspace &&
                  "text-gray-900",
                isUser
                ? isFailed
                  ? "bg-red-950/40 text-red-200 border border-red-800/60 rounded-br-[4px]"
                  : "bg-user-bubble text-workspace-text border border-user-bubble-border rounded-br-[4px]"
                : variant === "agent"
                  ? isWorkspace
                    ? "bg-workspace-active text-workspace-text border border-workspace-border"
                    : "bg-agent-bubble text-gray-900 border border-green-200/80"
                  : isWorkspace
                    ? "bg-workspace-active text-workspace-text border border-workspace-border"
                    : "bg-clinic-bubble text-gray-800 border border-gray-200/80"
              )}
            >
              {showAnswerLanguage && onAnswerLanguage ? (
                <AnswerLanguageChoice disabled={actionsDisabled || !showEnrichment} onChoose={onAnswerLanguage} />
              ) : null}
              {renderAssistantContent()}
              {showCitations && citations ? <CitationList items={citations} /> : null}
              {showEnglishTutorBlocks ? (
                <EnglishTutorEnvelopeBlocks
                  components={customComponents ?? []}
                  locale={locale}
                  lowConfidence={lowConfidence}
                  onFocusComposer={onFocusComposer}
                  onExamSelect={onExamSelect}
                />
              ) : null}
              {showEtForm && etForm ? (
                <EtFormBlock
                  form={etForm}
                  active={etFormActive}
                  prefill={etFormPrefill}
                  onSubmit={actionsDisabled ? undefined : onEtFormSubmit}
                  // KAZI-1505 (Reply form 0.4.1 "Cancel", Chat row): sent through the same form channel as an answer.
                  onCancel={
                    actionsDisabled || !onEtFormSubmit
                      ? undefined
                      : () => onEtFormSubmit(buildEtFormCancel(etForm, tForm("dropSent")))
                  }
                />
              ) : null}
              {showNextActionRow ? (
                <MessageEnrichmentActions
                  actions={visibleNextActions}
                  locale={locale}
                  onAction={onNextAction}
                  disabled={actionsDisabled}
                  placement="inline"
                />
              ) : null}
              {showReferral && agentEmoji && agentName && (
                <ReferralPrompt
                  agentEmoji={agentEmoji}
                  agentName={agentName}
                  reason={referral.reason}
                  onAccept={onReferralAccept}
                  onDismiss={onReferralDismiss}
                  disabled={referralDisabled}
                />
              )}
              {showSpaceNudge && (
                <SpaceNudgePrompt
                  nudge={spaceNudge}
                  onAccept={onSpaceNudgeAccept}
                  onDismiss={onSpaceNudgeDismiss}
                  disabled={referralDisabled || actionsDisabled}
                />
              )}
            </div>
            {showMessageActions && composerTarget ? (
              <MessageActions
                content={content}
                messageId={messageId}
                serverMessageId={serverMessageId}
                feedbackEnabled={feedbackEnabled}
                composerTarget={composerTarget}
                disabled={actionsDisabled}
                className="px-1"
              />
            ) : null}
            {isFailed ? (
              <NotSentMarker retryAt={retryAt} onRetry={onRetry} />
            ) : null}
            {isQueued ? <QueuedMarker onRetry={onRetry} /> : null}
            {showCapabilityChip && capabilityId ? (
              <SearchCapabilityChip playbookId={playbookId} />
            ) : null}
            {showIntentBadge && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full self-start bg-blue-100 text-primary">
                {intent}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** D15: after 10 seconds of waiting, add a line saying so and keep waiting. */
export const SLOW_WAIT_MS = 10_000;

function WaitingIndicator({ label }: { label: string }) {
  const tStates = useTranslations("states");
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setSlow(true), SLOW_WAIT_MS);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <span className="inline-flex flex-col gap-1 text-muted-foreground">
      <span className="inline-flex items-center gap-2">
        <span className="inline-flex gap-1 align-middle" aria-hidden>
          <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce-dot" />
          <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce-dot [animation-delay:0.15s]" />
          <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce-dot [animation-delay:0.3s]" />
        </span>
        <span>{label}</span>
      </span>
      {slow ? (
        <span className="text-xs" role="status" data-testid="reply-slow">
          {tStates("slow")}
        </span>
      ) : null}
    </span>
  );
}

/**
 * D16: a message typed offline waits to be sent. Once the device is back
 * online it is sent automatically; "Try again" is offered too, so a queued
 * message can never be left with no way to send it.
 */
function QueuedMarker({ onRetry }: { onRetry?: () => void }) {
  const tStates = useTranslations("states");
  const online = useOnlineStatus();
  return (
    <div
      className="flex items-center gap-2 self-end px-1 text-xs text-gray-600"
      data-testid="message-queued"
    >
      <span className="inline-flex items-center gap-1">
        <Clock className="h-3.5 w-3.5" aria-hidden />
        {tStates("queued")}
      </span>
      {online && onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[44px] min-w-[44px] px-1 font-medium text-gray-700 underline-offset-2 hover:text-gray-900 hover:underline"
        >
          {tStates("retry")}
        </button>
      ) : null}
    </div>
  );
}

/**
 * D13 / Busy: the bubble stays, is marked "Not sent", and offers "Try again".
 * While the server asks the client to wait (`retryAt`), the line says the AI
 * is busy with a countdown, and "Try again" stays disabled until it ends.
 */
function NotSentMarker({
  retryAt,
  onRetry,
}: {
  retryAt?: number;
  onRetry?: () => void;
}) {
  const tStates = useTranslations("states");
  const [seconds, setSeconds] = useState(() => secondsUntil(retryAt));
  useEffect(() => {
    setSeconds(secondsUntil(retryAt));
    if (!retryAt) return;
    const id = window.setInterval(() => {
      const left = secondsUntil(retryAt);
      setSeconds(left);
      if (left <= 0) window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, [retryAt]);
  const waiting = seconds > 0;
  return (
    <div
      className="flex items-center gap-2 self-end px-1 text-xs text-red-600"
      data-testid="message-not-sent"
    >
      <span className="inline-flex items-center gap-1">
        <AlertCircle className="h-3.5 w-3.5" aria-hidden />
        {waiting ? tStates("busy", { seconds }) : tStates("notSent")}
      </span>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          disabled={waiting}
          className="min-h-[44px] min-w-[44px] px-1 font-medium text-red-700 underline-offset-2 hover:text-red-800 hover:underline disabled:cursor-not-allowed disabled:text-gray-400 disabled:no-underline"
        >
          {tStates("retry")}
        </button>
      ) : null}
    </div>
  );
}
