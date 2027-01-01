'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, Lightbulb, Loader2, MessagesSquare, Mic, MicOff } from 'lucide-react';

import { BlockedHelpDialog, ListeningIndicator } from '@/components/radio/voice-parts';
import { useDialogFocusTrap } from '@/hooks/use-dialog-focus-trap';
import { useHandsFreeMic } from '@/hooks/use-hands-free-mic';
import { useLiveMic } from '@/hooks/use-live-mic';
import { useUIStore } from '@/lib/store';
import { useSentencePlayer, type PlayableSentence } from '@/hooks/use-sentence-player';
import { newRadioRequestId } from '@/lib/radio/api';
import { LIVE_NOTICE_MS, newLiveTurnId } from '@/lib/radio/live-recording';
import { liveAudioElement, liveMicDenied } from '@/lib/radio/live-session';
import { LiveTurnUpload } from '@/lib/radio/live-uploader';
import { RADIO_PAGE } from '@/lib/radio/theme';
import { SLOW_AFTER_MS, blockedHelpPlatform } from '@/lib/radio/voice';
import {
  SCENARIO_CODE_CHUNKS_MISSING,
  SCENARIO_CODE_ENDED,
  SCENARIO_CODE_NOT_DONE,
  getScenarioClosing,
  getScenarioProgress,
  getScenarioTurn,
  postScenarioChunk,
  postScenarioEnd,
  postScenarioEvents,
  scenarioPauseOf,
  sendScenarioEnd,
} from '@/lib/scenario/api';
import { labelSep } from '@/lib/scenario/label';
import { sceneReviewHref, scenesHref } from '@/lib/scenario/routes';
import {
  sceneMicConsented,
  setFinishedScene,
  setSceneMicConsented,
  peekStartedScene,
  releaseStartedScene,
  type StartedScene,
} from '@/lib/scenario/session';
import { getTelegramWebApp, isTelegramWebApp } from '@/lib/telegram';
import { cn } from '@/lib/utils';
import type { ApiResponse } from '@/types';
import type {
  ScenarioCard,
  ScenarioEventKind,
  ScenarioNotice,
  ScenarioOpeningSegment,
  ScenarioTurn,
} from '@/types/scenario';
import { VoiceSettingsMenu } from '@/components/voice/voice-settings-menu';
import { useHoldPress } from '@/components/voice/use-hold-press';
import { SceneStatusLine, SceneVoiceOrb, type SceneStatus } from '@/components/scenes/scene-voice-orb';
import { HANDS_FREE_OPEN_DELAY_MS, handsFreePreferred, setHandsFreePreferred } from '@/lib/scenario/hands-free';
import { useVoiceSettings } from '@/lib/voice/settings';

/** `GET …/closing` answered `pending` with no `retry_after_ms`, or `GET …/progress` failed: ask again after this. */
export const SCENE_POLL_MS = 1_000;
/** The talk follows its newest line while the user is within this distance of its end. */
export const SCENE_FOLLOW_PX = 80;
/** The app stops asking for the closing line after this long and opens the review (Closing). */
export const SCENE_CLOSING_GIVE_UP_MS = 20_000;

/** One entry of the talk: a role line, or the marker that the user spoke (never a transcript: the server sends none). */
export interface TalkItem {
  key: string;
  who: 'role' | 'you';
  text?: string;
  /** On a turn the user spoke Chinese: one way to say it in English. */
  suggest?: string | null;
}

type PartKind = 'opening' | 'reply' | 'closing';
interface PartLine {
  seq: number;
  text: string;
  audioUrl: string | null;
  pending: boolean;
}
interface Part {
  key: number;
  kind: PartKind;
  lines: PartLine[];
  /** For `reply`: the answer's turn, to fetch `pending` audio, and whether it was the scene's last turn. */
  turnId?: string;
  final?: boolean;
}

/**
 * Where the scene is:
 * - `talk`: the role is speaking or waiting; the microphone may be tapped;
 * - `recording`, `waiting` (the last piece is in flight);
 * - `closing`: no further turn; the closing line is being fetched or played, then the review opens;
 * - `ended`: ended without an answer; the notice and one button;
 * - `care`: a card that covers the screen. `unavailable`: said above where the microphone is, with Retry; End stays in reach.
 */
type Phase = 'talk' | 'recording' | 'waiting' | 'closing' | 'ended' | 'care' | 'unavailable';
type MicBlock = null | 'blocked' | 'no_device';

const fromSegments = (segments: ScenarioOpeningSegment[]): PartLine[] =>
  [...segments].sort((a, b) => a.seq - b.seq).map((s) => ({ seq: s.seq, text: s.text, audioUrl: s.audio_url ?? null, pending: s.pending ?? false }));

/**
 * The scene screen (KAZI-1502; kazispace-ui scenario-english.md 0.1, The scene screen · Care).
 *
 * Opened only by Start on a task card, which hands the scene over in memory. Opened with nothing in hand (a
 * reload, a link): back to the scene list, whose `open_session_id` ends the scene that was left.
 */
export function SceneScreen({ locale }: { locale: string }) {
  const router = useRouter();
  // Read in render, handed over after mount (KAZI-1537): a second render of the initializer sees the same scene.
  const [scene] = useState<StartedScene | null>(() => peekStartedScene());
  useEffect(() => {
    if (scene) releaseStartedScene(scene);
    else router.replace(scenesHref(locale));
  }, [scene, router, locale]);
  if (!scene) return null;
  return <SceneView scene={scene} locale={locale} />;
}

/**
 * Leaving ends the scene: End, back, another destination or closing the tab stop the voice and the microphone
 * at once and send `POST …/end` (`user_end`), never waited for. Nothing asks "are you sure?".
 */
function SceneView({ scene, locale }: { scene: StartedScene; locale: string }) {
  const t = useTranslations('scenes');
  const tMic = useTranslations('radio.mic');
  const tStates = useTranslations('states');
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const { session, lastResult } = scene;
  const card = session.card;
  const sessionId = session.session_id;
  const limits = session.limits;

  const [phase, setPhase] = useState<Phase>('talk');
  const [history, setHistory] = useState<TalkItem[]>([]);
  const [part, setPart] = useState<Part>(() => ({ key: 1, kind: 'opening', lines: fromSegments(session.opening) }));
  const [turnsDone, setTurnsDone] = useState(0);
  const [goals, setGoals] = useState<Record<string, boolean>>({});
  const [taskDone, setTaskDone] = useState<'no' | 'due' | 'answered'>('no');
  const [ending, setEnding] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const [notice, setNotice] = useState<ScenarioNotice | null>(null);
  // Age rules: the server's message when a recording was refused for rest hours or the day's time.
  const [pausedMessage, setPausedMessage] = useState<string | null>(null);
  const [closingWait, setClosingWait] = useState(false);
  const [slow, setSlow] = useState(false);
  const [micBlock, setMicBlock] = useState<MicBlock>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [goalsOpen, setGoalsOpen] = useState(false);

  const partKey = useRef(1);
  const over = useRef(false);
  /** The server has ended the scene (a last turn, an `ended` answer, care, End now): leaving sends nothing more. */
  const serverEnded = useRef(false);
  const upload = useRef<LiveTurnUpload<ScenarioTurn> | null>(null);
  const lastPiece = useRef<{ seq: number; audio: Blob; durationMs: number } | null>(null);
  const fetchedTurn = useRef<string | null>(null);
  const pollToken = useRef(0);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  // ---- Ending: once, whichever way the user leaves. `pagehide` because closing a tab never unmounts.
  // The unmount ending waits one task (KAZI-1537): React's development StrictMode runs this effect's cleanup and
  // then the effect again on first mount, and that remount cancels it. A real unmount has no remount, so it ends.
  const pendingEnd = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (pendingEnd.current !== null) {
      clearTimeout(pendingEnd.current);
      pendingEnd.current = null;
    }
    const end = () => {
      if (over.current && serverEnded.current) return;
      over.current = true;
      upload.current?.stop();
      if (!serverEnded.current) {
        serverEnded.current = true;
        sendScenarioEnd(sessionId, 'user_end');
      }
    };
    window.addEventListener('pagehide', end);
    return () => {
      window.removeEventListener('pagehide', end);
      // The voice stops at once; the ending itself waits for the remount check above.
      upload.current?.stop();
      pendingEnd.current = setTimeout(() => {
        pendingEnd.current = null;
        end();
      }, 0);
    };
  }, [sessionId]);

  const goList = useCallback(() => routerRef.current.replace(scenesHref(locale)), [locale]);
  /** The review takes the scene screen's place in history (Screens and back). */
  const goReview = useCallback(() => {
    setFinishedScene({ sessionId, cardKey: card.key, lastResult });
    routerRef.current.replace(sceneReviewHref(locale, sessionId));
  }, [card.key, lastResult, locale, sessionId]);

  // ---- Events: best effort; a failed batch is sent once more and then dropped (Events).
  const sendEvent = useCallback(
    (kind: ScenarioEventKind, choice?: 'end' | 'continue') => {
      const events = [{ client_event_id: newRadioRequestId('ev'), kind, ...(choice ? { choice } : {}) }];
      void postScenarioEvents(sessionId, events)
        .then((res) => (res.success ? res : postScenarioEvents(sessionId, events)))
        .catch(() => undefined);
    },
    [sessionId]
  );

  // ---- Playing the role's lines.
  const sentences: PlayableSentence[] = useMemo(
    () => part.lines.map((l) => ({ seq: l.seq, text: l.text, audioUrl: l.audioUrl, pending: l.pending })),
    [part.lines]
  );
  const onPartDone = useRef<() => void>(() => undefined);
  const player = useSentencePlayer({
    sentences,
    speed: 1,
    autoplay: true,
    partKey: part.key,
    element: liveAudioElement(),
    onDone: () => onPartDone.current(),
  });
  const playerRef = useRef(player);
  playerRef.current = player;
  const partRef = useRef(part);
  partRef.current = part;
  const kept = useRef(new Set<number>());

  // A part's lines join the talk when it finishes, or, when a tap cuts it short, the lines it reached.
  const keepLines = useCallback((p: Part, count: number) => {
    if (kept.current.has(p.key)) return;
    kept.current.add(p.key);
    const lines = p.lines.slice(0, count);
    if (lines.length) setHistory((h) => [...h, ...lines.map((l) => ({ key: `${p.key}-${l.seq}`, who: 'role' as const, text: l.text }))]);
  }, []);

  const play = useCallback(
    (p: Omit<Part, 'key'>, before: TalkItem[] = []) => {
      const prev = partRef.current;
      keepLines(prev, playerRef.current.done ? prev.lines.length : Math.min(prev.lines.length, playerRef.current.index + 1));
      if (before.length) setHistory((h) => [...h, ...before]);
      partKey.current += 1;
      setPart({ ...p, key: partKey.current });
    },
    [keepLines]
  );

  // ---- Progress: asked after every reply; stops when the user starts the next recording (Progress).
  const pollProgress = useCallback(async () => {
    const token = (pollToken.current += 1);
    while (!over.current && pollToken.current === token) {
      const res = await getScenarioProgress(sessionId);
      if (over.current || pollToken.current !== token) return;
      let wait: number | null = null;
      if (res.success && res.data) {
        // A goal that is done never goes back to not done.
        setGoals((g) => ({ ...g, ...Object.fromEntries(Object.entries(res.data?.goals ?? {}).filter(([, done]) => done)) }));
        // Shown once per scene, whatever `task_done` says afterwards.
        if (res.data.task_done) setTaskDone((s) => (s === 'no' ? 'due' : s));
        wait = res.data.retry_after_ms ?? null;
      } else if (res.errorCode === 'NETWORK_ERROR') {
        wait = SCENE_POLL_MS;
      }
      if (wait === null) return;
      await new Promise((r) => setTimeout(r, wait));
    }
  }, [sessionId]);

  // ---- Closing: the role's last line where there is one, then the review (Closing).
  const playClosing = useCallback(
    (segments: ScenarioOpeningSegment[]) => {
      setClosingWait(false);
      const lines = fromSegments(segments);
      if (!lines.length) {
        goReview();
        return;
      }
      play({ kind: 'closing', lines });
    },
    [goReview, play]
  );

  const fetchClosing = useCallback(async () => {
    setPhase('closing');
    setClosingWait(true);
    const started = Date.now();
    while (!over.current) {
      const res = await getScenarioClosing(sessionId);
      if (over.current) return;
      if (res.success && res.data?.status === 'ready') {
        playClosing(res.data.closing);
        return;
      }
      const pending = res.success && res.data?.status === 'pending';
      // `409 scenario_no_closing`, any other answer, or 20 seconds of asking: the review.
      if ((!pending && res.errorCode !== 'NETWORK_ERROR') || Date.now() - started >= SCENE_CLOSING_GIVE_UP_MS) {
        goReview();
        return;
      }
      await new Promise((r) => setTimeout(r, (pending && res.data?.retry_after_ms) || SCENE_POLL_MS));
    }
  }, [goReview, playClosing, sessionId]);

  // ---- What happens when a part has played.
  onPartDone.current = () => {
    const p = part;
    keepLines(p, p.lines.length);
    if (over.current && p.kind !== 'closing') return;
    if (p.kind === 'reply' && p.final) void fetchClosing();
    if (p.kind === 'closing') goReview();
  };

  // An answer with `pending` lines: ask once, while its first line plays.
  useEffect(() => {
    if (part.kind !== 'reply' || !part.turnId || !part.lines.some((l) => l.pending)) return;
    if (fetchedTurn.current === part.turnId) return;
    fetchedTurn.current = part.turnId;
    const key = part.key;
    void getScenarioTurn(sessionId, part.turnId).then((res) => {
      if (!res.success || !res.data || over.current) return;
      const byseq = new Map(res.data.segments.map((s) => [s.seq, s]));
      setPart((p) =>
        p.key !== key
          ? p
          : {
              ...p,
              lines: p.lines.map((l) => {
                const s = byseq.get(l.seq);
                return s && s.audio_url ? { ...l, audioUrl: s.audio_url, pending: false } : { ...l, pending: false };
              }),
            }
      );
    });
  }, [part, sessionId]);

  // ---- Care: the voice stops, the microphone stays off, the talk is cleared, a card that stays.
  const toCare = useCallback((n: ScenarioNotice) => {
    over.current = true;
    serverEnded.current = true;
    upload.current?.stop();
    playerRef.current.pause();
    setHistory([]);
    setNotice(n);
    setPhase('care');
  }, []);

  const toEnded = useCallback((n: ScenarioNotice) => {
    over.current = true;
    serverEnded.current = true;
    playerRef.current.pause();
    setNotice(n);
    setPhase('ended');
  }, []);

  // ---- An answer to the last piece.
  const handleAnswer = useCallback(
    (res: ApiResponse<ScenarioTurn | { received: number }>) => {
      if (over.current) return;
      setSlow(false);
      if (res.success && res.data && 'kind' in res.data) {
        const turn = res.data;
        const n = turn.notice ?? null;
        if (turn.kind === 'crisis') {
          toCare(n ?? { kind: 'paused', code: 'crisis', text: '' });
          return;
        }
        if (turn.kind === 'retry') {
          // The recording could not be used: a line above the microphone; the turn counter does not go up.
          setLine(n?.text ?? null);
          setPhase('talk');
          return;
        }
        if (turn.kind === 'ended') {
          toEnded(n ?? { kind: 'ended', code: SCENARIO_CODE_ENDED, text: t('sessionEnded') });
          return;
        }
        const final = turn.kind === 'final';
        if (final) serverEnded.current = true;
        setTurnsDone((n0) => turn.turn_no ?? n0 + 1);
        setPhase(final ? 'closing' : 'talk');
        const you: TalkItem = { key: `you-${turn.turn_id}`, who: 'you', suggest: turn.used_chinese ? turn.suggest ?? null : null };
        const lines = [...turn.segments]
          .sort((a, b) => a.seq - b.seq)
          .map((s) => ({ seq: s.seq, text: s.text, audioUrl: s.audio_url ?? null, pending: s.pending }));
        if (final && !lines.length) {
          // Left the scene twice in what they said: no role line; the closing line is a neutral one.
          play({ kind: 'reply', lines: [], turnId: turn.turn_id, final: false }, [you]);
          void fetchClosing();
          return;
        }
        play({ kind: 'reply', lines, turnId: turn.turn_id, final }, [you]);
        // Not after a `final` answer (Progress).
        if (!final) void pollProgress();
        return;
      }
      if (res.status === 409 && res.errorCode === SCENARIO_CODE_ENDED) {
        // The time limit, or another tab: said, then the review.
        toEnded({ kind: 'ended', code: SCENARIO_CODE_ENDED, text: t('sessionEnded') });
        return;
      }
      if (res.status === 503 || res.errorCode === 'NETWORK_ERROR') {
        // The role cannot answer right now: the scene has not ended; Retry sends the last piece again.
        setPhase('unavailable');
        return;
      }
      if (scenarioPauseOf(res)) {
        // Age rules (0.10): rest hours began, or today's time ran out, in the middle of a scene. The server's
        // message, no more recording; the scene can still be ended (End in the header) and its review opens.
        setPausedMessage(res.error ?? t('unavailable'));
        setPhase('unavailable');
        return;
      }
      // `scenario_session_not_found`, `403`, `404`, `422` (a bug in the app): back to the scene list.
      over.current = true;
      serverEnded.current = res.status !== 422;
      goList();
    },
    [fetchClosing, goList, play, pollProgress, t, toCare, toEnded]
  );

  // ---- Recording.
  // KAZI-1838, hands-free talk: one turn can be answered twice (an `auto` piece and then Done); the first wins.
  const answeredUploads = useRef(new WeakSet<object>());
  const answerOnce = useCallback(
    (up: object, res: ApiResponse<ScenarioTurn | { received: number }>) => {
      if (answeredUploads.current.has(up)) return;
      answeredUploads.current.add(up);
      handleAnswer(res);
    },
    [handleAnswer]
  );
  const sendFinal = (seq: number, audio: Blob, durationMs: number) => {
    const up = upload.current;
    if (!up || over.current) return;
    lastPiece.current = { seq, audio, durationMs };
    setPhase('waiting');
    void up.finish(seq, audio, durationMs).then((res) => answerOnce(up, res));
  };
  const tapMicHook = useLiveMic({
    limits,
    onPiece: (seq, audio, durationMs) => upload.current?.addPiece(seq, audio, durationMs),
    onFinal: sendFinal,
  });
  const [handsFreeOn, setHandsFreeOn] = useState(() => handsFreePreferred());
  const [handsFreeBroken, setHandsFreeBroken] = useState(false);
  /** KAZI-1845, the status line: `auto` pieces whose answer is not back yet, and whether this turn sent any. */
  const [checking, setChecking] = useState(0);
  const [piecesSent, setPiecesSent] = useState(false);
  /** Hands-free talk: the server offers it and the user turned its switch on. The switch is its own: it does not
   *  depend on Hold to record, and while it is on the microphone button works by tap. */
  const handsFree = limits.hands_free === true && handsFreeOn && !handsFreeBroken;
  const handsFreeMic = useHandsFreeMic({
    limits,
    onPiece: (seq, audio, durationMs) => {
      const up = upload.current;
      if (!up || over.current) return;
      // KAZI-1845: the status line says a piece is being read for "finished?" until its answer is back.
      setPiecesSent(true);
      setChecking((n) => n + 1);
      void up.addAutoPiece(seq, audio, durationMs).then((res) => {
        if (upload.current === up) setChecking((n) => Math.max(0, n - 1));
        if (over.current || upload.current !== up || answeredUploads.current.has(up)) return;
        const answered = res.success && !!res.data && 'kind' in res.data;
        // `202`: keep listening. The network or a `503` on a piece: keep listening too; Done sends it again.
        const gone = !res.success && res.status !== 0 && res.status !== 503 && res.errorCode !== 'NETWORK_ERROR';
        if (!answered && !gone) return;
        // Done was tapped while this piece was still being read: the last piece answers the turn. The server may
        // refuse this one then (its pieces were already taken); that is not the turn's answer.
        if (!answered && up.finishing) return;
        // The turn is over: the microphone goes off, and what was being recorded is dropped.
        handsFreeRef.current.stop();
        answerOnce(up, res);
      });
    },
    onFinal: sendFinal,
  });
  const handsFreeRef = useRef(handsFreeMic);
  handsFreeRef.current = handsFreeMic;
  const mic = handsFree ? handsFreeMic : tapMicHook;
  const micRef = useRef(mic);
  micRef.current = mic;
  const tapMicRef = useRef(tapMicHook);
  tapMicRef.current = tapMicHook;

  const record = useCallback(async () => {
    let opened = await micRef.current.open();
    if (opened === 'no_device' && micRef.current === handsFreeRef.current) {
      // This browser cannot hear when speech starts: the tap microphone from here on.
      setHandsFreeBroken(true);
      opened = await tapMicRef.current.open();
    }
    if (opened !== 'ok') {
      setMicBlock(opened);
      // The tap was the user's request: a blocked microphone opens the help at once.
      if (opened === 'blocked') setHelpOpen(true);
      return;
    }
    if (over.current) return;
    // The app stops asking for the progress when the user starts the next recording; the next answer starts it again.
    pollToken.current += 1;
    upload.current = new LiveTurnUpload<ScenarioTurn>({
      sessionId,
      turnId: newLiveTurnId(),
      mime: '',
      post: postScenarioChunk,
      missingCode: SCENARIO_CODE_CHUNKS_MISSING,
    });
    setChecking(0);
    setPiecesSent(false);
    setPhase('recording');
  }, [sessionId]);

  /** KAZI-1715, Hold to record: a press too short to be speech drops the recording; nothing was sent. */
  const cancelMic = useCallback((): boolean => {
    if (!micRef.current.cancel()) return false;
    upload.current?.stop();
    upload.current = null;
    setPhase('talk');
    return true;
  }, []);

  const tapMic = useCallback(async () => {
    if (phaseRef.current !== 'talk' || over.current) return;
    if (micBlock === 'blocked') {
      setHelpOpen(true);
      return;
    }
    if (micBlock) return;
    // Explain first, then ask: once per device. Not when the system has already blocked the microphone.
    // The role keeps speaking behind the card: "Not now" must not leave a line cut off with no way to hear it.
    if (!sceneMicConsented() && !(await liveMicDenied())) {
      setConsentOpen(true);
      return;
    }
    // Tapping while the role speaks stops the role and starts recording.
    playerRef.current.pause();
    setLine(null);
    await record();
  }, [micBlock, record]);

  const allowMic = useCallback(() => {
    setSceneMicConsented();
    setConsentOpen(false);
    playerRef.current.pause();
    setLine(null);
    void record();
  }, [record]);

  /** `503` or the network on the last piece: the same piece again. Sending it again never makes the role answer twice. */
  const retryAnswer = useCallback(() => {
    const up = upload.current;
    const piece = lastPiece.current;
    if (!up || !piece || over.current) return;
    setPhase('waiting');
    void up.finish(piece.seq, piece.audio, piece.durationMs).then(handleAnswer);
  }, [handleAnswer]);

  // A `retry` line goes after 3 seconds.
  useEffect(() => {
    if (!line) return;
    const id = setTimeout(() => setLine(null), LIVE_NOTICE_MS);
    return () => clearTimeout(id);
  }, [line]);

  // Working: `states.slow` after 10 seconds.
  useEffect(() => {
    if (phase !== 'waiting') return;
    const id = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(id);
  }, [phase]);

  // Going to the background: a recording is sent as if Done; otherwise the voice pauses, and resumes on return.
  const pausedByHide = useRef(false);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        if (micRef.current === handsFreeRef.current && micRef.current.state === 'recording' && !handsFreeRef.current.hasSpeech()) {
          // Hands-free and nothing said yet: nothing to send; the microphone opens again on return.
          handsFreeRef.current.stop();
          upload.current?.stop();
          upload.current = null;
          setPhase('talk');
        } else if (micRef.current.state === 'recording') {
          micRef.current.done();
        } else if (playerRef.current.playing) {
          pausedByHide.current = true;
          playerRef.current.pause();
        }
      } else {
        setShown((n) => n + 1);
        if (!pausedByHide.current) return;
        pausedByHide.current = false;
        if (phaseRef.current !== 'care' && phaseRef.current !== 'ended') playerRef.current.play();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // ---- End: the voice and the microphone stop in the same moment as the tap; then the review.
  const end = useCallback(() => {
    over.current = true;
    upload.current?.stop();
    // KAZI-1845: the hands-free microphone goes off with the tap, not when the page is replaced.
    handsFreeRef.current.stop();
    playerRef.current.pause();
    if (!serverEnded.current) {
      serverEnded.current = true;
      sendScenarioEnd(sessionId, 'user_end');
    }
    goReview();
  }, [goReview, sessionId]);

  // Telegram's back button is End.
  const endRef = useRef(end);
  endRef.current = end;
  useEffect(() => {
    if (!isTelegramWebApp()) return;
    const back = getTelegramWebApp()?.BackButton;
    if (!back) return;
    const onBack = () => endRef.current();
    back.onClick(onBack);
    back.show();
    return () => {
      back.offClick(onBack);
      back.hide();
    };
  }, []);

  // ---- The task done card: once, after the role's current line, never while the user is recording.
  const showTaskDone = taskDone === 'due' && phase === 'talk' && !player.playing && !consentOpen;
  const keepGoing = useCallback(() => {
    setTaskDone('answered');
    sendEvent('scenario_done_choice', 'continue');
  }, [sendEvent]);
  const endNow = useCallback(async () => {
    if (ending) return;
    setEnding(true);
    sendEvent('scenario_done_choice', 'end');
    const res = await postScenarioEnd(sessionId, 'done_end');
    setEnding(false);
    setTaskDone('answered');
    if (over.current) return;
    if (res.success && res.data) {
      serverEnded.current = true;
      pollToken.current += 1;
      setPhase('closing');
      playClosing(res.data.closing);
      return;
    }
    if (res.status === 409 && res.errorCode === SCENARIO_CODE_ENDED) {
      toEnded({ kind: 'ended', code: SCENARIO_CODE_ENDED, text: t('sessionEnded') });
    }
    // `409 scenario_not_done` (the goals are not all done after all) and anything else: the card closes and the talk goes on.
    void SCENARIO_CODE_NOT_DONE;
  }, [ending, playClosing, sendEvent, sessionId, t, toEnded]);

  // ---- What is on screen. A part already moved to the talk is not drawn twice.
  const current: TalkItem[] = kept.current.has(part.key)
    ? []
    : part.lines.slice(0, Math.min(part.lines.length, player.index + 1)).map((l) => ({ key: `${part.key}-${l.seq}`, who: 'role' as const, text: l.text }));
  const talk = phase === 'care' ? [] : [...history, ...current];
  const activeKey = player.playing ? `${part.key}-${part.lines[player.index]?.seq}` : null;
  // The newest line comes into view (a new item, the line being spoken, the foot of the screen changing with the
  // phase), but only for a user who is at the end of the talk: one who scrolled up to reread is left where they are.
  const talkBox = useRef<HTMLDivElement | null>(null);
  const atEnd = useRef(true);
  /** Our own smooth scroll is on its way: its scroll events are not the user's. */
  const following = useRef(false);
  const onTalkScroll = useCallback(() => {
    const el = talkBox.current;
    if (!el) return;
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (following.current) {
      if (gap <= 2) following.current = false;
      return;
    }
    atEnd.current = gap <= SCENE_FOLLOW_PX;
  }, []);
  /** A wheel, a touch, a press, a key or focus moving in the talk is the user's: from here the scroll position is theirs again. */
  const onTalkTouch = useCallback(() => {
    following.current = false;
  }, []);
  useEffect(() => {
    const el = talkBox.current;
    if (!el || !atEnd.current) return;
    // Already at the end: nothing will scroll, so no scroll event would come to end the following (#452 R1).
    if (el.scrollHeight - el.scrollTop - el.clientHeight <= 2) return;
    following.current = true;
    if (typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    else el.scrollTop = el.scrollHeight;
  }, [talk.length, activeKey, closingWait, phase]);
  const micOpen = phase === 'talk' && !micBlock && !showTaskDone;

  // KAZI-1838, hands-free talk: the microphone opens by itself once the role's lines have finished. Not before
  // the "explain first" card has been answered on this device: the first tap is the user's.
  useEffect(() => {
    if (!handsFree || !micOpen || player.playing || consentOpen || helpOpen || over.current) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (!sceneMicConsented()) return;
    const id = setTimeout(() => {
      if (phaseRef.current === 'talk' && !playerRef.current.playing && !over.current) void record();
    }, HANDS_FREE_OPEN_DELAY_MS);
    return () => clearTimeout(id);
  }, [handsFree, micOpen, player.playing, consentOpen, helpOpen, record, shown]);

  const toggleHandsFree = () => {
    const on = !handsFreeOn;
    if (!on && handsFree && phase === 'recording') {
      // Turned off while it listens: what was said is sent as the turn; with nothing said the microphone just closes.
      if (handsFreeRef.current.hasSpeech()) handsFreeRef.current.done();
      else {
        handsFreeRef.current.stop();
        upload.current?.stop();
        upload.current = null;
        setPhase('talk');
      }
    }
    setHandsFreePreferred(on);
    setHandsFreeOn(on);
  };
  /** The switch is shown wherever the server offers hands-free talk and this browser can do it. */
  const handsFreeOffered = limits.hands_free === true && !handsFreeBroken;
  /** KAZI-1845, Done: the screen shows the turn as sent at once; the last piece follows when the recorder hands it over. */
  const doneNow = () => {
    if (handsFree && phase === 'recording') {
      // Only when there was a recording to end: an answer that arrived in the same moment keeps its own state.
      if (handsFreeRef.current.done()) setPhase('waiting');
      return;
    }
    micRef.current.done();
  };
  /** KAZI-1845: one line under the microphone saying what is happening now. */
  const status: SceneStatus | null =
    phase === 'waiting'
      ? 'thinking'
      : phase === 'recording'
        ? !handsFree
          ? 'recording'
          : handsFreeMic.heard
            ? 'hearing'
            : checking > 0
              ? 'checking'
              : piecesSent
                ? 'stillListening'
                : 'listening'
        : phase === 'talk' && player.playing && !consentOpen
          ? handsFree
            ? 'roleSpeakingAuto'
            : 'roleSpeaking'
          : null;
  const turnNo = Math.min(turnsDone + 1, card.turns_max);
  const metCount = card.goals.filter((g) => goals[g.key] === true).length;
  const cover = 'fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4';
  const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-radio-accent-start to-radio-accent-end px-5 text-sm font-medium text-white ring-2 ring-radio-ring disabled:opacity-60';
  const plain = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-radio-muted px-4 text-sm text-radio-text';

  return (
    <div className={cn('flex h-full flex-col', RADIO_PAGE)} data-testid="scene-screen" data-phase={phase}>
      <header className="bg-radio-bar px-4 py-2">
        {/* KAZI-1537: the header's ends line up with the talk's column, not the window's edges, on desktop. */}
        <div className="mx-auto flex max-w-content items-center gap-3" data-testid="scene-header-row">
        <button type="button" onClick={end} data-testid="scene-end" className="min-h-11 rounded-lg px-3 text-sm font-medium text-radio-text hover:bg-radio-surface-raised">
          {t('end')}
        </button>
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
          <span lang="en" className="truncate text-base font-semibold text-radio-text" data-testid="scene-role-name">
            {card.role_name}
          </span>
          {/* Always shown: the user is talking to an AI playing a part (Layout). */}
          <span className="shrink-0 rounded-full bg-radio-surface-raised px-2 py-0.5 text-xs text-radio-secondary" data-testid="scene-ai-label">
            {t('aiLabel')}
          </span>
        </div>
        <span className="shrink-0 text-xs text-radio-secondary" data-testid="scene-turn">
          {t('turn', { n: turnNo, total: card.turns_max })}
        </span>
        </div>
      </header>
      {/* KAZI-1541 (0.5): the turn bar — decorative, the counter text says the same. */}
      <div aria-hidden className="h-1 w-full bg-radio-muted/30" data-testid="scene-turn-bar">
        <div
          className="h-full bg-radio-progress transition-[width] duration-300"
          style={{ width: `${Math.round((Math.min(turnsDone, card.turns_max) / card.turns_max) * 100)}%` }}
        />
      </div>
      <p className="sr-only" role="status">{`${card.role_name}, ${t('aiLabel')}`}</p>

      <div ref={talkBox} onScroll={onTalkScroll} onWheel={onTalkTouch} onTouchStart={onTalkTouch} onPointerDown={onTalkTouch} onKeyDown={onTalkTouch} onFocus={onTalkTouch} data-testid="scene-talk-box" className="flex-1 overflow-y-auto px-4 py-4">
        {/* KAZI-1541 (0.5): the goal strip — a mark per goal and the count; one tap target for the goals sheet. */}
        <div className="mx-auto mb-4 max-w-content">
          <button
            type="button"
            onClick={() => {
              setGoalsOpen(true);
              sendEvent('scenario_hint_tap');
            }}
            data-testid="scene-goals-open"
            aria-label={`${t('goals.open')}, ${t('goalsMet', { met: metCount, total: card.goals.length })}`}
            className="flex min-h-11 w-full items-center gap-3 rounded-xl bg-radio-surface px-3 py-2 text-left text-sm text-radio-secondary hover:ring-1 hover:ring-radio-muted"
          >
            <span className="flex items-center gap-1.5" aria-hidden>
              {card.goals.map((g) => (
                <GoalMark key={g.key} done={goals[g.key] === true} />
              ))}
            </span>
            <span aria-hidden data-testid="scene-goals-count" className="flex-1">
              {t('goalsMet', { met: metCount, total: card.goals.length })}
            </span>
            {/* A card-shaped tap target (0.5 Look): filled, a chevron, a hover ring. */}
            <ChevronRight className="h-4 w-4 shrink-0 text-radio-muted" aria-hidden />
          </button>
        </div>
        <ol className="mx-auto flex max-w-content flex-col gap-3" data-testid="scene-talk" aria-live="polite">
          {talk.map((item, i) =>
            item.who === 'you' ? (
              <li key={item.key} data-testid="scene-you" className="flex flex-col items-end gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-2xl rounded-br-sm bg-radio-surface-raised px-3 py-2 text-sm text-radio-secondary">
                  <Mic className="h-3.5 w-3.5" aria-hidden />
                  {t('youSpoke')}
                </span>
                {item.suggest ? (
                  // KAZI-1541 (0.5): the suggestion as a hint card.
                  <p className="flex max-w-[85%] items-start gap-2 rounded-xl bg-radio-surface px-3 py-2 text-left text-sm" data-testid="scene-suggest">
                    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-radio-now" aria-hidden />
                    <span>
                      <span className="text-radio-muted">
                        {t('suggest')}
                        {labelSep(locale)}
                      </span>
                      <span lang="en" className="text-radio-text">
                        {item.suggest}
                      </span>
                    </span>
                  </p>
                ) : null}
              </li>
            ) : (
              <li key={item.key} lang="en" data-testid="scene-line" aria-current={item.key === activeKey ? 'true' : undefined} className="flex items-start gap-2">
                {/* KAZI-1541 (0.5): the role's icon leads the first line of each answer; later lines keep its space. */}
                <span aria-hidden className="mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-radio-surface-raised" data-testid="scene-role-icon" style={{ visibility: startsAnswer(talk, i) ? 'visible' : 'hidden' }}>
                  <MessagesSquare className="h-3.5 w-3.5 text-radio-secondary" />
                </span>
                <span
                  data-testid="scene-bubble"
                  className={cn(
                    'max-w-[85%] rounded-2xl rounded-tl-sm px-3 py-2 text-base leading-relaxed',
                    item.key === activeKey
                      ? 'bg-radio-surface-raised font-medium text-radio-text ring-2 ring-radio-ring'
                      : 'bg-radio-surface text-radio-secondary'
                  )}
                >
                  {item.text}
                </span>
              </li>
            )
          )}
          {closingWait ? (
            <li role="status" data-testid="scene-closing-wait" className="px-3 py-2 text-sm text-radio-secondary">
              {t('closing.wait')}
            </li>
          ) : null}
        </ol>
      </div>

      <footer className="px-4 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] pt-3">
        {consentOpen && phase === 'talk' ? (
          <SceneConsentCard onAllow={allowMic} onLater={() => setConsentOpen(false)} />
        ) : phase === 'ended' ? (
          <div className="mx-auto flex max-w-content flex-col items-center gap-3" data-testid="scene-ended">
            {/* Written by the server; shown exactly as sent. */}
            <p role="status" className="text-sm text-radio-text" data-testid="scene-notice">
              {notice?.text}
            </p>
            {notice?.kind === 'quota' ? (
              // The day's scenes ran out: no review.
              <button type="button" onClick={goList} data-testid="scene-done" className={primary}>
                {t('done')}
              </button>
            ) : (
              <button type="button" onClick={goReview} data-testid="scene-review-open" className={primary}>
                {t('review.open')}
              </button>
            )}
          </div>
        ) : phase === 'unavailable' ? (
          // In the page, not over it: the scene has not ended, and End in the header must stay in reach.
          <div className="mx-auto flex max-w-content flex-col items-center gap-3" data-testid="scene-unavailable">
            {pausedMessage ? (
              // Not an error, and nothing to retry: the pause lifts on the server's side.
              <p role="status" className="text-sm text-radio-text" data-testid="scene-age-gate">
                {pausedMessage}
              </p>
            ) : (
              <>
                <p role="alert" className="text-sm text-radio-text">
                  {t('unavailable')}
                </p>
                <button type="button" onClick={retryAnswer} data-testid="scene-unavailable-retry" className={primary}>
                  {tStates('retry')}
                </button>
              </>
            )}
          </div>
        ) : phase === 'closing' ? null : (
          <div className="mx-auto flex max-w-content flex-col items-center gap-2">
            {line ? (
              <p role="status" data-testid="scene-retry-line" className="text-sm text-radio-secondary">
                {line}
              </p>
            ) : null}
            {/* KAZI-1845: the orb says what is happening. Hands-free has no "recording 0:05" pill: time is not the point there. */}
            {status ? <SceneStatusLine status={status} text={t(`status.${status}`)} /> : null}
            <ListeningIndicator on={mic.state === 'recording' && !handsFree} />
            <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-3">
              {handsFreeOffered ? (
                <button
                  type="button"
                  role="switch"
                  aria-checked={handsFreeOn}
                  onClick={toggleHandsFree}
                  disabled={phase === 'waiting' || (phase === 'recording' && !handsFree)}
                  data-testid="scene-hands-free-toggle"
                  className="flex flex-col items-center gap-1 justify-self-end text-xs text-radio-secondary disabled:opacity-50"
                >
                  <span
                    aria-hidden
                    className={cn(
                      'relative inline-block h-6 w-11 rounded-full transition-colors',
                      handsFreeOn ? 'bg-radio-accent-start' : 'bg-radio-muted'
                    )}
                  >
                    <span className={cn('absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform', handsFreeOn && 'translate-x-5')} />
                  </span>
                  {t('mic.handsFree')}
                </button>
              ) : (
                <span aria-hidden />
              )}
            <SceneMicButton
              handsFree={handsFree}
              phase={phase}
              open={micOpen}
              block={micBlock}
              slow={slow}
              onTap={() => void tapMic()}
              onDone={doneNow}
              onCancel={cancelMic}
              interrupted={consentOpen || helpOpen}
              labels={{ talk: t('mic.talk'), done: t('mic.done'), slow: tStates('slow'), blocked: tMic('blockedHelp.title'), unavailable: t('unavailable') }}
            />
              {/* The orb sits beside the microphone (Owen, 2027-01-01), so the talk keeps its room. */}
              {status ? <SceneVoiceOrb status={status} level={mic.level} /> : <span aria-hidden />}
            </div>

            {phase === 'recording' && mic.secondsLeft !== null ? (
              <p data-testid="scene-remaining" className="text-sm font-medium text-radio-text" aria-live={mic.secondsLeft === 10 ? 'polite' : 'off'}>
                {t('mic.remaining', { s: mic.secondsLeft })}
              </p>
            ) : null}
          </div>
        )}
      </footer>

      {showTaskDone ? (
        <div className={cover}>
          {/* Escape is "Keep going": the choice that ends nothing. */}
          <TrapDialog onEscape={keepGoing} role="dialog" aria-labelledby="scene-task-done-title" data-testid="scene-task-done" className="w-full max-w-md rounded-2xl bg-radio-surface p-5 outline-none">
            {/* KAZI-1541 (0.5): a decorative check. */}
            <span aria-hidden data-testid="scene-task-done-check" className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-full bg-radio-now text-radio-bar">
              <Check className="h-5 w-5" />
            </span>
            <h2 id="scene-task-done-title" className="text-base font-semibold text-radio-text">
              {t('taskDone.title')}
            </h2>
            <p className="mt-2 text-sm text-radio-secondary">{t('taskDone.body')}</p>
            {/* Two buttons of equal weight. */}
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => void endNow()} disabled={ending} data-testid="scene-task-done-end" className={cn(plain, 'flex-1')}>
                {ending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
                {t('taskDone.end')}
              </button>
              <button type="button" onClick={keepGoing} disabled={ending} data-testid="scene-task-done-continue" className={cn(plain, 'flex-1')}>
                {t('taskDone.continue')}
              </button>
            </div>
          </TrapDialog>
        </div>
      ) : null}

      {goalsOpen ? (
        <GoalsSheet card={card} goals={goals} onClose={() => setGoalsOpen(false)} onExpression={() => sendEvent('scenario_expression_tap')} />
      ) : null}

      {phase === 'care' && notice ? (
        <div className={cover}>
          <TrapDialog role="alertdialog" aria-describedby="scene-care-text" data-testid="scene-care" className="w-full max-w-md rounded-2xl bg-radio-surface p-5 outline-none">
            <p id="scene-care-text" className="whitespace-pre-line text-base text-radio-text">
              {notice.text}
            </p>
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={goList} data-testid="scene-care-done" className={plain}>
                {t('done')}
              </button>
            </div>
          </TrapDialog>
        </div>
      ) : null}

      {helpOpen ? (
        <BlockedHelpDialog
          platform={blockedHelpPlatform(typeof navigator !== 'undefined' ? navigator.userAgent : '', {
            telegram: isTelegramWebApp(),
            maxTouchPoints: typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
          })}
          onClose={() => setHelpOpen(false)}
        />
      ) : null}
    </div>
  );
}

/** Tap to talk · Done while recording · a spinner while the answer comes · unavailable without a microphone. */
function SceneMicButton({
  phase,
  open,
  block,
  slow,
  onTap,
  onDone,
  onCancel,
  labels,
  interrupted = false,
  handsFree = false,
}: {
  /** KAZI-1838: hands-free talk is on, so the button works by tap whatever Hold to record says. */
  handsFree?: boolean;
  /** KAZI-1715: the "explain first" card or the help took over the press (Hold to record). */
  interrupted?: boolean;
  /** KAZI-1715, Hold to record: a press too short to be speech. `true` ⇒ dropped, nothing sent. */
  onCancel: () => boolean;
  phase: Phase;
  open: boolean;
  block: MicBlock;
  slow: boolean;
  onTap: () => void;
  onDone: () => void;
  labels: { talk: string; done: string; slow: string; blocked: string; unavailable: string };
}) {
  const tVoice = useTranslations('voice');
  const holdToRecord = useVoiceSettings().holdToRecord && !handsFree;
  const showToast = useUIStore((s) => s.showToast);
  const hold = useHoldPress({
    recording: phase === 'recording',
    interrupted,
    onStart: onTap,
    onEnd: onDone,
    onShort: () => {
      if (onCancel()) showToast(tVoice('holdHint'), 'info');
    },
  });
  // KAZI-1715: the arrow for the shared mic settings sits beside the button, which stays centred. Ready and
  // recording render the same <button> in the same place, so a held finger is never on a replaced element.
  const withSettings = (button: React.ReactNode, settingsDisabled = false) => (
    <div className="flex items-center gap-1" data-mode={holdToRecord ? 'hold' : 'tap'}>
      <span className="w-5" aria-hidden />
      {button}
      <VoiceSettingsMenu tone="inverse" align="end" disabled={settingsDisabled} />
    </div>
  );
  const ring = 'inline-flex min-h-16 min-w-16 items-center justify-center gap-2 rounded-full px-5 text-sm font-medium';
  if (phase === 'recording') {
    return withSettings(
      <button
        type="button"
        {...(holdToRecord ? hold : { onClick: onDone })}
        data-testid="scene-mic" data-state="recording"
        className={cn(ring, 'bg-radio-recording text-radio-on-accent ring-2 ring-radio-recording-ring', holdToRecord && 'select-none touch-none')}
      >
        {holdToRecord ? tVoice('releaseToSend') : labels.done}
      </button>,
      true
    );
  }
  if (phase === 'waiting') {
    return (
      <div className="flex flex-col items-center gap-1">
        <button type="button" disabled aria-busy="true" aria-label={labels.talk} data-testid="scene-mic" data-state="working" className={cn(ring, 'bg-radio-surface-raised text-radio-secondary')}>
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
        </button>
        {slow ? (
          <span data-testid="scene-slow" className="text-xs text-radio-secondary">
            {labels.slow}
          </span>
        ) : null}
      </div>
    );
  }
  if (block) {
    return withSettings(
      <button
        type="button"
        onClick={onTap}
        disabled={block === 'no_device'}
        aria-label={block === 'blocked' ? labels.blocked : labels.unavailable}
        data-testid="scene-mic"
        data-state="unavailable"
        className={cn(ring, 'bg-radio-surface-raised text-radio-muted')}
      >
        <MicOff className="h-6 w-6" aria-hidden />
      </button>
    );
  }
  return withSettings(
    <button
      type="button"
      {...(holdToRecord ? hold : { onClick: onTap })}
      disabled={!open}
      data-testid="scene-mic"
      data-state={open ? 'ready' : 'off'}
      className={cn(ring, 'bg-gradient-to-r from-radio-accent-start to-radio-accent-end text-white ring-2 ring-radio-ring disabled:opacity-40', holdToRecord && 'select-none touch-none')}
    >
      <Mic className="h-6 w-6" aria-hidden />
      {holdToRecord ? tVoice('holdToTalk') : labels.talk}
    </button>
  );
}

/** The "explain first" card before the system's microphone prompt: two buttons of equal weight. */
function SceneConsentCard({ onAllow, onLater }: { onAllow: () => void; onLater: () => void }) {
  const t = useTranslations('scenes.consent');
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  const btn = 'min-h-11 flex-1 rounded-lg border border-radio-muted bg-radio-surface px-3 py-2 text-sm font-medium text-radio-text hover:bg-radio-surface-raised';
  return (
    <section ref={ref} tabIndex={-1} aria-labelledby="scene-consent-title" data-testid="scene-consent" className="mx-auto max-w-content rounded-xl border border-radio-surface-raised p-4 outline-none">
      <h2 id="scene-consent-title" className="text-sm font-semibold text-radio-text">
        {t('title')}
      </h2>
      <p className="mt-1 text-sm text-radio-secondary">{t('body')}</p>
      <div className="mt-3 flex gap-2">
        <button type="button" className={btn} onClick={onAllow} data-testid="scene-consent-allow">
          {t('allow')}
        </button>
        <button type="button" className={btn} onClick={onLater} data-testid="scene-consent-later">
          {t('later')}
        </button>
      </div>
    </section>
  );
}

/** A role line starts an answer when nothing, or something other than the same part's line, is before it. */
function startsAnswer(talk: TalkItem[], i: number): boolean {
  const prev = talk[i - 1];
  if (!prev || prev.who !== 'role') return true;
  const part = (key: string) => key.slice(0, key.lastIndexOf('-'));
  return part(prev.key) !== part(talk[i].key);
}

/** A goal's mark (Scenario English 0.5, Goal strip): done ⇒ a filled now-playing circle with a check. */
function GoalMark({ done, size = 'sm' }: { done: boolean; size?: 'sm' | 'md' }) {
  const box = size === 'md' ? 'h-5 w-5' : 'h-4 w-4';
  return (
    <span
      data-testid="scene-goal-mark"
      data-done={done ? 'true' : 'false'}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full',
        box,
        done ? 'bg-radio-now text-radio-bar' : 'border border-radio-muted'
      )}
    >
      {done ? <Check className={size === 'md' ? 'h-3.5 w-3.5' : 'h-3 w-3'} aria-hidden /> : null}
    </span>
  );
}

/**
 * The goals sheet (scenario-english.md, The goals sheet): the task card's goals, ticked when the latest
 * progress says done, and the useful expressions under the goal they help. Never what the user said.
 */
function GoalsSheet({
  card,
  goals,
  onClose,
  onExpression,
}: {
  card: ScenarioCard;
  goals: Record<string, boolean>;
  onClose: () => void;
  onExpression: () => void;
}) {
  const t = useTranslations('scenes');
  const tNotice = useTranslations('radio.notice');
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 sm:items-center">
      <TrapDialog onEscape={onClose} role="dialog" aria-labelledby="scene-goals-title" data-testid="scene-goals" className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-radio-surface p-5 outline-none sm:rounded-2xl">
        <h2 id="scene-goals-title" className="text-base font-semibold text-radio-text">
          {t('card.goals')}
        </h2>
        <ol className="mt-3 space-y-3">
          {card.goals.map((goal) => {
            const done = goals[goal.key] === true;
            return (
              <li key={goal.key} data-testid="scene-goals-goal" data-done={done ? 'true' : 'false'}>
                <p className="flex items-start gap-2 text-sm text-radio-text">
                  <span aria-hidden className="mt-0.5">
                    <GoalMark done={done} size="md" />
                  </span>
                  <span>
                    {goal.text}
                    {done ? <span className="sr-only">{` (${t('goal.met')})`}</span> : null}
                  </span>
                </p>
                {/* Toggles here, so outlined like every button in Scenes (0.5); the task card's chips are filled. */}
                <ul className="ml-7 mt-2 flex flex-wrap gap-2">
                  {card.target_expressions
                    .filter((e) => e.goal === goal.key)
                    .map((e) => (
                      <li key={e.text}>
                        <button
                          type="button"
                          lang="en"
                          aria-pressed={open === e.text}
                          onClick={() => {
                            setOpen((cur) => (cur === e.text ? null : e.text));
                            onExpression();
                          }}
                          data-testid="scene-goals-expression"
                          className={cn('min-h-11 rounded-lg border border-radio-muted px-3 text-left text-sm text-radio-secondary hover:bg-radio-surface-raised', open === e.text && 'bg-radio-surface-raised font-medium text-radio-text')}
                        >
                          {e.text}
                        </button>
                      </li>
                    ))}
                </ul>
              </li>
            );
          })}
        </ol>
        <div className="mt-4 flex justify-end">
          <button type="button" onClick={onClose} data-testid="scene-goals-close" className="min-h-11 rounded-lg border border-radio-muted px-4 text-sm text-radio-text">
            {tNotice('close')}
          </button>
        </div>
      </TrapDialog>
    </div>
  );
}

/**
 * A card that covers the screen (scenario-english.md, Accessibility): focus moves in, is kept inside, and
 * returns to what opened it. Escape does `onEscape`; a card with no way out but its one button passes none.
 */
function TrapDialog({
  onEscape,
  children,
  ...rest
}: { onEscape?: () => void; children: React.ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocusTrap({ open: true, onClose: onEscape ?? (() => undefined), dialogRef: ref, initialFocusRef: ref });
  return (
    <div ref={ref} tabIndex={-1} aria-modal="true" {...rest}>
      {children}
    </div>
  );
}
