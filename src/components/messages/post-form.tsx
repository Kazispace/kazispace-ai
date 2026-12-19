'use client';

import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft, Loader2, Mic, Square, X } from 'lucide-react';

import { CommunityNameSheet } from '@/components/messages/community-name-sheet';
import { POST_KINDS, Skeleton, chipClass, postKindName } from '@/components/messages/community-parts';
import { AgeRequired, JoinToTakePart, MutedLine, WriteRefusalLine, writeBlock, writeRefusalOf, type WriteRefusal } from '@/components/messages/community-writing';
import { ScreenshotStrip } from '@/components/messages/screenshot-strip';
import { useJoinGroup } from '@/components/messages/use-join-group';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useAuthReady } from '@/hooks/use-auth-ready';
import {
  FEEDBACK_SCREENSHOT_MAX_MB,
  POST_PICTURES_MAX,
  POST_RECORDING_MAX_SECONDS,
  POST_TEXT_MAX,
  createPost,
  getGroup,
} from '@/lib/messages/api';
import { useCommunityStore } from '@/lib/messages/community-store';
import { NO_RECORDING, createRecorder, recordingType, type Recording } from '@/lib/messages/recording';
import { groupHref, messagesHref } from '@/lib/messages/routes';
import type { CommunityGroup } from '@/types/messages';
import { screenshotIds, screenshotList, screenshotsUploading, type Screenshot } from '@/lib/messages/screenshots';
import { VoiceSettingsMenu } from '@/components/voice/voice-settings-menu';
import { useHoldPress } from '@/components/voice/use-hold-press';
import { useUIStore } from '@/lib/store';
import { useVoiceSettings } from '@/lib/voice/settings';
import { cn } from '@/lib/utils';

/** The counter is announced once this few characters are left. */
const COUNTER_NEAR = 100;

/**
 * Writing a post (KAZI-1603; messages.md, Writing a post), for members: a kind from the user's `post_kinds`,
 * the text, and up to four pictures or one recording, never both. Attachments are uploaded when picked or
 * recorded, and deleted when removed or discarded. After posting, the app returns to the group.
 *
 * A user who is not a member of the group (the address opened by hand, or the group left meanwhile) sees
 * "Join this group to post, comment or like" with Join in place of the form, before anything is written.
 * If the group cannot be read the form is shown and the server decides.
 *
 * Leaving by the back link with something written asks first. Nothing is kept as a draft.
 */
export function PostForm({ locale, groupId }: { locale: string; groupId: number | null }) {
  const t = useTranslations('messages');
  const tNav = useTranslations('nav');
  const tStates = useTranslations('states');
  const router = useRouter();
  const { ready, authenticated } = useAuthReady();
  const profile = useCommunityStore((s) => s.profile);
  const [group, setGroup] = useState<CommunityGroup | null>(null);
  const [groupRead, setGroupRead] = useState(false);
  const groupName = group?.name ?? null;
  const joining = useJoinGroup(locale, setGroup);
  const [kind, setKind] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [pictures, setPictures] = useState<readonly Screenshot[]>([]);
  const [recording, setRecording] = useState<Recording>(NO_RECORDING);
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<WriteRefusal | null>(null);
  const [naming, setNaming] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const canRecord = useMemo(() => recordingType() != null, []);

  const picturesRef = useRef<readonly Screenshot[]>([]);
  picturesRef.current = pictures;
  const shots = useMemo(
    () =>
      screenshotList(
        () => picturesRef.current,
        (update) => {
          picturesRef.current = update(picturesRef.current);
          setPictures(picturesRef.current);
        }
      ),
    []
  );
  const recordingRef = useRef<Recording>(NO_RECORDING);
  const recorder = useMemo(
    () =>
      createRecorder(
        () => recordingRef.current,
        (next) => {
          recordingRef.current = next;
          setRecording(next);
        }
      ),
    []
  );

  // KAZI-1715: the shared mic settings. A post's recording is not transcribed, so only Hold to record applies.
  const { holdToRecord } = useVoiceSettings();
  const tVoice = useTranslations('voice');
  const showToast = useUIStore((s) => s.showToast);
  const hold = useHoldPress({
    recording: recording.state === 'recording',
    interrupted: false,
    onStart: () => void recorder.start(),
    onEnd: () => recorder.stop(),
    // A press too short to be speech: nothing is kept (mic-settings.md).
    onShort: () => {
      recorder.remove();
      showToast(tVoice('holdHint'), 'info');
    },
  });

  const back = groupId != null ? groupHref(locale, groupId) : messagesHref(locale);
  const enabled = ready && authenticated;
  useEffect(() => {
    if (groupId == null) {
      router.replace(messagesHref(locale));
      return;
    }
    if (!enabled) return;
    void useCommunityStore.getState().loadProfile();
    let live = true;
    void getGroup(groupId).then((res) => {
      if (!live) return;
      if (res.success && res.data) setGroup(res.data);
      else if (res.status === 404) router.replace(messagesHref(locale));
      setGroupRead(true);
    });
    return () => {
      live = false;
    };
  }, [enabled, groupId, locale, router]);

  // Attachments that were never sent are deleted when the screen is left.
  useEffect(
    () => () => {
      shots.discard();
      recorder.remove();
    },
    [shots, recorder]
  );

  // The kinds the user may write. With one only, it is chosen and shown, not asked.
  const kinds = POST_KINDS.filter((k) => profile?.post_kinds.includes(k));
  const onlyKind = kinds.length === 1 ? kinds[0] : null;
  const chosen = onlyKind ?? (kind && kinds.includes(kind) ? kind : null);

  const hasPictures = pictures.length > 0;
  const hasRecording = recording.state !== 'idle';
  const uploading = screenshotsUploading(pictures) || recording.state === 'recording' || recording.state === 'uploading';
  const dirty = text.trim().length > 0 || hasPictures || hasRecording;
  const canSend = chosen != null && text.trim().length > 0 && !uploading && !sending;

  const send = async () => {
    if (groupId == null || chosen == null || !text.trim() || uploading || sending) return;
    setSending(true);
    setRefusal(null);
    const images = screenshotIds(picturesRef.current);
    const audio = recordingRef.current.fileId;
    const res = await createPost(groupId, {
      kind: chosen,
      text: text.trim(),
      ...(images.length ? { images } : {}),
      ...(audio ? { audio } : {}),
    });
    setSending(false);
    if (res.success) {
      // They belong to the post now: nothing is deleted.
      shots.sent();
      recorder.sent();
      router.replace(groupHref(locale, groupId));
      return;
    }
    const why = writeRefusalOf(res, { audio: audio != null });
    setRefusal(why);
    if (why.kind === 'name') setNaming(true);
    // Left or removed meanwhile: the form gives way to Join.
    if (why.kind === 'notMember') {
      void getGroup(groupId).then((again) => {
        if (again.success && again.data) setGroup(again.data);
      });
    }
    // A kind this user may not write: it should not have been offered. The kinds are read again.
    if (why.kind === 'minorKind') {
      setKind(null);
      void useCommunityStore.getState().loadProfile();
    }
  };

  const leave = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    if (dirty) setConfirmLeave(true);
    else router.push(back);
  };

  const left = POST_TEXT_MAX - text.length;
  const block = writeBlock(profile);

  return (
    <div className="flex h-full flex-col bg-workspace-bg" data-testid="post-form">
      <header className="shrink-0 border-b border-workspace-border">
        <div className="mx-auto w-full max-w-content px-4">
          <a
            href={back}
            onClick={leave}
            aria-label={tNav('backTo', { destination: groupName ?? tNav('messages') })}
            data-testid="post-form-back"
            className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            {groupName ?? tNav('messages')}
          </a>
          <h1 className="pb-3 text-xl font-semibold text-workspace-text">{t('community.post.form.title')}</h1>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-content px-4 py-4">
          {profile == null || !groupRead ? (
            <Skeleton testId="post-form-loading" />
          ) : group && group.membership !== 'active' ? (
            <JoinToTakePart group={group} busy={joining.busy} removed={joining.removed} onJoin={() => void joining.join(group)} />
          ) : block === 'muted' ? (
            <MutedLine locale={locale} until={profile.muted_until} />
          ) : block === 'age' ? (
            <AgeRequired locale={locale} />
          ) : (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void send();
              }}
            >
              <p className="text-sm text-workspace-secondary" data-testid="post-form-purpose">
                {t('community.post.form.purpose')}
              </p>
              <fieldset>
                <legend className="mb-1 block text-sm font-medium text-workspace-text">{t('community.post.form.kind')}</legend>
                {onlyKind ? (
                  <p className="text-base text-workspace-text" data-testid="post-form-only-kind">
                    {postKindName(t, onlyKind)}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {kinds.map((k) => (
                      <button key={k} type="button" aria-pressed={chosen === k} onClick={() => setKind(k)} data-testid={`post-form-kind-${k}`} className={chipClass(chosen === k)}>
                        {postKindName(t, k)}
                      </button>
                    ))}
                  </div>
                )}
              </fieldset>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-workspace-text">{t('community.post.form.text')}</span>
                <textarea
                  value={text}
                  onChange={(event) => setText(event.target.value.slice(0, POST_TEXT_MAX))}
                  maxLength={POST_TEXT_MAX}
                  rows={6}
                  data-testid="post-form-text"
                  className="w-full rounded-lg border border-workspace-border bg-workspace-input p-3 text-base text-workspace-text focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
                <span
                  className="mt-1 block text-right text-xs text-workspace-secondary"
                  aria-live={left <= COUNTER_NEAR ? 'polite' : 'off'}
                  data-testid="post-form-counter"
                >
                  {t('feedback.form.counter', { count: text.length, max: POST_TEXT_MAX })}
                </span>
              </label>

              {/* Pictures or one recording, never both: adding one kind disables the other. */}
              <div>
                <p className="mb-1 text-sm font-medium text-workspace-text">{t('community.post.form.pictures')}</p>
                <ScreenshotStrip
                  shots={pictures}
                  list={shots}
                  disabled={hasRecording || sending}
                  onRefused={() => setRefusal({ kind: 'picture' })}
                  labels={{ add: t('community.post.form.pictures'), remove: t('community.post.form.removePicture') }}
                />
                <p className="mt-1 text-xs text-workspace-secondary">
                  {t('feedback.form.screenshotHint', { max: POST_PICTURES_MAX, size: FEEDBACK_SCREENSHOT_MAX_MB })}
                </p>
              </div>
              {canRecord ? (
                <div data-testid="post-form-recording" data-state={recording.state}>
                  {recording.state === 'idle' || recording.state === 'recording' ? (
                    // KAZI-1715: Record and Stop are one button in one place, so a held finger stays on it.
                    <div className="flex items-center gap-1">
                      {recording.state === 'idle' ? (
                        <Button
                          type="button"
                          variant="outline"
                          className={cn('min-h-11', holdToRecord && 'select-none touch-none')}
                          disabled={hasPictures || sending}
                          {...(holdToRecord ? hold : { onClick: () => void recorder.start() })}
                          data-testid="post-form-record"
                        >
                          <Mic className="mr-2 h-4 w-4" aria-hidden />
                          {holdToRecord ? tVoice('holdToRecord') : t('community.post.form.record')}
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          className={cn('min-h-11', holdToRecord && 'select-none touch-none')}
                          {...(holdToRecord ? hold : { onClick: () => recorder.stop() })}
                          data-testid="post-form-stop"
                        >
                          <Square className="mr-2 h-4 w-4" aria-hidden />
                          {holdToRecord ? tVoice('releaseToStop') : t('community.post.form.stopRecording')}
                          <span className="ml-2 tabular-nums" aria-live="off">
                            {recording.seconds}/{POST_RECORDING_MAX_SECONDS}
                          </span>
                        </Button>
                      )}
                      <VoiceSettingsMenu transcribes={false} placement="down" disabled={recording.state === 'recording'} />
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {recording.preview ? <audio controls src={recording.preview} className="h-11 max-w-full" data-testid="post-form-playback" /> : null}
                      {recording.state === 'uploading' ? <Loader2 className="h-4 w-4 animate-spin text-workspace-muted" aria-hidden /> : null}
                      {recording.state === 'failed' ? (
                        <button type="button" onClick={() => recorder.retry()} className="min-h-11 text-sm font-medium text-primary hover:underline" data-testid="post-form-recording-retry">
                          {tStates('retry')}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        aria-label={t('community.post.form.removeRecording')}
                        onClick={() => recorder.remove()}
                        disabled={sending}
                        data-testid="post-form-recording-remove"
                        className="flex h-11 w-11 items-center justify-center rounded-lg text-workspace-secondary hover:bg-workspace-hover"
                      >
                        <X className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                  )}
                  <p className="mt-1 text-xs text-workspace-secondary">{t('community.post.form.recordHint', { seconds: POST_RECORDING_MAX_SECONDS })}</p>
                  {recording.refused ? (
                    <p role="alert" className="mt-1 text-sm text-feedback-error" data-testid="post-form-recording-refused">
                      {t('community.error.audio')}
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div>
                <WriteRefusalLine locale={locale} refusal={refusal} />
                <Button type="submit" disabled={!canSend} className="min-h-11 w-full sm:w-auto" data-testid="post-form-send">
                  {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
                  {t('community.post.form.send')}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmLeave}
        title={t('community.post.form.discardTitle')}
        description={t('feedback.form.discardBody')}
        confirmLabel={t('feedback.form.discardYes')}
        cancelLabel={t('feedback.form.discardNo')}
        destructive
        onConfirm={() => {
          setConfirmLeave(false);
          router.push(back);
        }}
        onCancel={() => setConfirmLeave(false)}
      />
      {/* No community name yet: the sheet, then the app sends again. */}
      <CommunityNameSheet open={naming} onClose={() => setNaming(false)} onSaved={() => void send()} />
      {joining.dialog}
    </div>
  );
}
