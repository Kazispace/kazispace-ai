'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, MoreHorizontal } from 'lucide-react';

import { BackLink } from '@/components/navigation/back-link';
import { AnswerCaptions, CareCard, NoticeCard, VoiceLine, explainQuestion } from '@/components/radio/ask-parts';
import { Captions, PlayerControls, PlayerShell } from '@/components/radio/player-parts';
import { EndingSummary } from '@/components/radio/radio-summary';
import {
  BlockedHelpDialog,
  ConsentCard,
  ListeningIndicator,
  MicButton,
  micButtonState,
} from '@/components/radio/voice-parts';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useBgm } from '@/hooks/use-bgm';
import { useRadioEvents } from '@/hooks/use-radio-events';
import { useRadioHome } from '@/hooks/use-radio-home';
import { useRadioSpeed } from '@/hooks/use-radio-speed';
import { useRadioMic, type RadioMicOpen } from '@/hooks/use-radio-mic';
import { AIGC_MORSE_URL } from '@/lib/radio/aigc-morse';
import { useSentencePlayer, type PlayableSentence, type PlayerSpeed } from '@/hooks/use-sentence-player';
import {
  getRadioRender,
  getRadioSave,
  newRadioRequestId,
  patchRadioPrefs,
  postRadioTurn,
  radioAccessOf,
} from '@/lib/radio/api';
import { sendPlayerLeft, trackRadioEvent } from '@/lib/radio/events';
import { postRadioTurnAudio } from '@/lib/radio/player-api';
import { isRadioLocale, radioHomeHref, radioSettingsHref } from '@/lib/radio/routes';
import { storyOfRadioSave } from '@/lib/radio/save-story';
import { rememberPlace, takePlace } from '@/lib/radio/settings';
import {
  DEFAULT_LISTEN_WINDOW_MS,
  SLOW_AFTER_MS,
  VOICE_LINE_MS,
  appCommandOf,
  blockedHelpPlatform,
  recordingFileName,
} from '@/lib/radio/voice';
import { buildClinicHubHref } from '@/lib/hub-entry';
import { useUIStore } from '@/lib/store';
import { isTelegramWebApp } from '@/lib/telegram';
import { radioChoiceNumber } from '@/lib/radio/format';
import { cn } from '@/lib/utils';
import type { ApiResponse } from '@/types';
import type {
  RadioAnswerSegment,
  RadioChoice,
  RadioGlossaryItem,
  RadioNotice,
  RadioPlayerResponse,
  RadioPosition,
  RadioRenderAudio,
  RadioSegment,
  RadioTurnInput,
} from '@/types/radio';

/** personal-radio.md, The audio of a part: at most 10 render requests for a complete part, one a second. */
export const RENDER_POLL_LIMIT = 10;
export const RENDER_POLL_INTERVAL_MS = 1000;
/**
 * A part written while it plays (personal-radio.md 0.21): the server ends every part within 45 s of the answer that
 * carried it, so the app keeps asking that long; still `writing` then ⇒ `GET saves` once, then at most one more minute.
 */
export const RENDER_WRITING_WAIT_MS = 45_000;
export const RENDER_WRITING_EXTRA_MS = 60_000;
/** Data · Busy: after 5 busy answers in a row the turn shows as failed. */
export const TURN_BUSY_LIMIT = 5;
/** Data · Saving settings: after 5 busy answers in a row the setting goes back. */
const PREFS_BUSY_LIMIT = 5;

type Load = { state: 'loading' } | { state: 'ready' } | { state: 'missing' } | { state: 'error' };
type PostTurn = (turnId: string, version: number) => Promise<ApiResponse<RadioPlayerResponse>>;
type FailedTurn = { turnId: string; version: number; post: PostTurn; spoken: boolean };
type VoiceLine = { text: string | null; sticky: boolean; key: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Choice readings sit after the part's sentences in the play queue, with their own seq range. */
const CHOICE_SEQ_BASE = 10_000;

/** A missing-pending sentence: still being made and no audio yet. */
const stillPending = (s: { pending: boolean; audio_url?: string | null }) => s.pending && !s.audio_url;

/**
 * Merges a `GET renders` answer into the part's sentences: audio for the sentences the app has (their text never
 * changes) and, on a part written while it plays (`grow`), the new sentences after them by `seq`, in order. A new
 * sentence with no text stops the append there, so a later one is never taken before it.
 */
function mergeRenderSegments(
  prev: RadioSegment[],
  rows: { seq: number; audio_url?: string | null; duration_ms?: number | null; pending: boolean; lang?: string | null; text?: string | null }[],
  grow: boolean
): RadioSegment[] {
  const bySeq = new Map(rows.map((r) => [r.seq, r]));
  const held = prev.map((s) => {
    const a = bySeq.get(s.seq);
    if (!a) return s;
    return { ...s, audio_url: a.audio_url ?? s.audio_url, duration_ms: a.duration_ms ?? s.duration_ms, pending: a.pending };
  });
  if (!grow) return held;
  let last = held.reduce((m, s) => Math.max(m, s.seq), Number.NEGATIVE_INFINITY);
  const added: RadioSegment[] = [];
  for (const a of [...rows].sort((x, y) => x.seq - y.seq)) {
    if (a.seq <= last) continue;
    if (typeof a.text !== 'string') break;
    const lang = a.lang === 'en' || a.lang === 'zh' ? a.lang : 'mix';
    added.push({ seq: a.seq, lang, text: a.text, audio_url: a.audio_url ?? null, duration_ms: a.duration_ms ?? null, pending: a.pending });
    last = a.seq;
  }
  return added.length ? [...held, ...added] : held;
}

/** A part's choices from its final `GET renders` answer; the letters follow the order, as in a turn's answer. */
function choicesFromRender(prev: RadioChoice[], rows: RadioRenderAudio['choices']): RadioChoice[] {
  if (prev.length) {
    const byId = new Map(rows.map((c) => [c.choice_id, c]));
    return prev.map((c) => {
      const a = byId.get(c.choice_id);
      return a ? { ...c, label: a.label ?? c.label, audio_url: a.audio_url ?? c.audio_url } : c;
    });
  }
  return rows.map((c, i) => ({ key: String.fromCharCode(65 + i), choice_id: c.choice_id, label: c.label ?? null, audio_url: c.audio_url ?? null }));
}

/**
 * A story in the player (KAZI-1209; personal-radio.md, Player · Voice · Notices · Data).
 *
 * Part 1: captions with sentence-by-sentence audio (polling `GET renders/{id}` for sentences still
 * being made), choices by tap, a continuation part moving on by itself (`advance`), the ending,
 * notices, busy turns resent with the same `turn_id`, and a story that moved on elsewhere (409
 * `save_conflict`) reloaded with `radio.notice.synced`.
 *
 * Part 2 (voice): the host reads the choices after the part; then the **listen window** opens when
 * the user agreed to voice, voice works in the region, the microphone is not blocked, the screen can
 * be seen and the user has tapped on this screen. The first choice point asks first (the consent
 * card). Silence or "not understood" twice ⇒ the story pauses (two-strike rule). A tap on the
 * microphone records at once. Recordings go to `POST saves/{id}/turn/audio`; the app carries out the
 * commands the server leaves to it (repeat, slower / faster, pause / continue, save, exit) and plays
 * the host's answer before carrying on. Tapping always works.
 *
 * Leaving the player (back, another destination, closing the tab) unmounts it, which stops the audio
 * and releases the microphone; the story's place is the server's last answered part.
 */
export function StoryPlayerScreen({ locale, saveId, from }: { locale: string; saveId: string; from: 'studio' | 'home' }) {
  const t = useTranslations('radio');
  const tNav = useTranslations('nav');
  const tStudio = useTranslations('studio');
  const tStates = useTranslations('states');
  const router = useRouter();
  const showToast = useUIStore((s) => s.showToast);
  const { ready, authenticated } = useAuthReady();
  const studioHref = buildClinicHubHref(locale);
  const backHref = from === 'studio' ? studioHref : radioHomeHref(locale);
  // A closed radio goes to the Radio destination, which says so (D36; ❌ former: Studio).
  const closedHref = radioHomeHref(locale);
  const { access: homeAccess, home, refresh: refreshHome, setHome } = useRadioHome({ enabled: ready && authenticated && isRadioLocale(locale) });
  // KAZI-1242 (D20 = E1): where the region must label, the line under the header and, once per visit, the
  // Morse "AI" rhythm before the first voiced sentence (never decided from the interface language).
  // The radio home did not answer (`unknown`: a 5xx, a network failure): label anyway, the safe side
  // (the user, 2026-11-11: option ⒜ "fail closed", recorded verbatim with its question on KAZI-1242 comment 15146).
  const mustLabel = home?.availability?.aigc_label === true || (isRadioLocale(locale) && homeAccess === 'unknown');
  const aigcLabel = mustLabel ? t('player.aigcLabel') : null;
  // Until the region has answered, no voice: a first sentence must not play before the rhythm it may need
  // (a link opened directly, or a reload, asks for the part before the radio home has answered).
  const labelUnknown = isRadioLocale(locale) && homeAccess === null;

  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [resp, setResp] = useState<RadioPlayerResponse | null>(null);
  // Speed (Player · Speed): the saved position, else the one for the listener's level.
  const { speed, slide: slideSpeed, save: saveSpeed, level: speedLevel } = useRadioSpeed({ band: resp?.profile.band ?? home?.profile?.band ?? null, home, setHome });
  const [segments, setSegments] = useState<RadioSegment[]>([]);
  const [choices, setChoices] = useState<RadioChoice[]>([]);
  const [answerCount, setAnswerCount] = useState(0);
  const [notice, setNotice] = useState<RadioNotice | null>(null);
  // Key phrases heard in this story so far (the ending summary lists up to 8).
  const [heardGlossary, setHeardGlossary] = useState<RadioGlossaryItem[]>([]);
  const [moreOpen, setMoreOpen] = useState(false);
  const resumeAt = useRef<number | null>(null);
  const [inFlight, setInFlight] = useState(false);
  const [slow, setSlow] = useState(false);
  const [failedTurn, setFailedTurn] = useState<FailedTurn | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Voice
  const [listenOn, setListenOn] = useState<boolean | null | undefined>(undefined);
  const [asrOff, setAsrOff] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [noDevice, setNoDevice] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [voiceLine, setVoiceLine] = useState<VoiceLine | null>(null);
  const [paused, setPaused] = useState(false);
  // The user paused (the control, or saying "pause"): the background music pauses with the voice.
  const [userPaused, setUserPaused] = useState(false);
  const [care, setCare] = useState<RadioNotice | null>(null);
  const [answer, setAnswer] = useState<{ segments: RadioAnswerSegment[]; key: number } | null>(null);

  const respRef = useRef<RadioPlayerResponse | null>(null);
  respRef.current = resp;
  // Router, translations and toast are read through refs so the load / turn callbacks stay stable
  // (a callback that changes on every render would re-run the load effect).
  const routerRef = useRef(router);
  routerRef.current = router;
  const tRef = useRef(t);
  tRef.current = t;
  const toastRef = useRef(showToast);
  toastRef.current = showToast;
  const tappedHere = useRef(false);
  const strikes = useRef(0);
  const tapOnlyHere = useRef(false);
  const wasPlaying = useRef(false);
  const spokenAt = useRef<RadioPosition | null>(null);
  const consentAsked = useRef(false);

  useEffect(() => {
    if (home && listenOn === undefined) setListenOn(home.prefs?.listen_window_on ?? null);
  }, [home, listenOn]);

  // A microphone the system has already blocked (where the browser can tell without asking).
  useEffect(() => {
    const perms = typeof navigator !== 'undefined' ? navigator.permissions : undefined;
    if (!perms?.query) return;
    perms
      .query({ name: 'microphone' as PermissionName })
      .then((st) => {
        setBlocked(st.state === 'denied');
        st.onchange = () => setBlocked(st.state === 'denied');
      })
      .catch(() => undefined);
  }, []);

  const addHeard = useCallback((fresh: RadioGlossaryItem[]) => {
    if (!fresh.length) return;
    setHeardGlossary((prev) => {
      const have = new Set(prev.map((g) => g.term.toLowerCase()));
      return [...prev, ...fresh.filter((g) => g.term && !have.has(g.term.toLowerCase()))];
    });
  }, []);

  /** Takes an answer in; true when it moved the story to a new part (which then plays by itself). */
  const accept = useCallback((next: RadioPlayerResponse, { restart = false }: { restart?: boolean } = {}): boolean => {
    const prev = respRef.current;
    const sameNode =
      !restart &&
      !!next.node &&
      !!prev?.node &&
      next.node.node_id === prev.node.node_id &&
      (next.node.render_id ?? null) === (prev.node.render_id ?? null);
    // An answer with no part (a command, a question, a "not understood") leaves the part as it is.
    const merged: RadioPlayerResponse = next.node
      ? next
      : { ...next, node: prev?.node ?? null, save_version: next.save_version ?? prev?.save_version ?? null };
    respRef.current = merged;
    setResp(merged);
    if (next.node && !sameNode) {
      setSegments(next.node.segments ?? []);
      setChoices(next.node.node_type === 'choice' ? next.node.choices ?? [] : []);
      setAnswerCount((n) => n + 1);
      addHeard(next.node.glossary ?? []);
      // The story moved on: voice works again at the new point.
      strikes.current = 0;
      tapOnlyHere.current = false;
      setVoiceLine(null);
    }
    const n = next.notice ?? null;
    const special = !!n && (n.kind === 'retry' || n.kind === 'paused' || n.code === 'input_self_harm');
    setNotice(special ? null : n);
    return !!next.node && !sameNode;
  }, [addHeard]);

  const closedOrMissing = useCallback(
    (status: number | undefined, errorCode: string | undefined, access: ReturnType<typeof radioAccessOf>) => {
      if (access === 'closed') {
        routerRef.current.replace(closedHref);
        return true;
      }
      if (status === 409 && (errorCode === 'save_not_found' || errorCode === 'story_not_found')) {
        setLoad({ state: 'missing' });
        return true;
      }
      return false;
    },
    [closedHref]
  );

  const reload = useCallback(async () => {
    const res = await getRadioSave(saveId);
    if (res.success && res.data) {
      accept(res.data, { restart: true });
      // Back from radio settings: resume from the sentence where the player stopped (same part only).
      if (res.data.node) resumeAt.current = takePlace(saveId, res.data.node.node_id);
      setLoad({ state: 'ready' });
      return;
    }
    if (!closedOrMissing(res.status, res.errorCode, radioAccessOf(res))) setLoad({ state: 'error' });
  }, [saveId, accept, closedOrMissing]);

  useEffect(() => {
    if (!isRadioLocale(locale)) {
      routerRef.current.replace(closedHref);
      return;
    }
    if (!ready || !authenticated) return;
    setLoad({ state: 'loading' });
    void reload();
  }, [locale, ready, authenticated, closedHref, reload, attempt]);

  // The audio of a part (personal-radio.md, The audio of a part · A part written while it plays): one GET renders/{id}
  // as soon as the answer arrives, for every part with a render id. Its `state` says which rules follow:
  // - complete (no `state`, or `done`): ask again only while a sentence is pending, ≤ 10 such answers, ≥ 1 s apart;
  // - `writing`: ask again (≥ 1 s apart) for 45 s from the answer, taking new sentences and, at `done`, the choices.
  const node = resp?.node ?? null;
  const renderId = node?.render_id ?? null;
  const voiceId = resp?.profile.voice_id ?? null;
  // The part may still grow: from its answer until a GET renders answer says it is complete. Narration that reaches
  // the last sentence meanwhile waits silently (`more` on the sentence player) instead of ending the part.
  const [partOpen, setPartOpen] = useState(false);
  const choicesRef = useRef(choices);
  choicesRef.current = choices;
  useEffect(() => {
    if (!renderId || !voiceId) {
      setPartOpen(false);
      return;
    }
    let live = true;
    const arrived = Date.now();
    setPartOpen(true);
    const isChoicePart = respRef.current?.node?.node_type === 'choice';
    const noVoiceForPending = () => setSegments((prev) => prev.map((s) => (s.pending ? { ...s, pending: false } : s)));
    /** The part is final: its choices and glossary (a part written while it plays), then whatever follows a part. */
    const finish = (data: Pick<RadioRenderAudio, 'choices' | 'glossary'>) => {
      const fresh = data.glossary ?? [];
      const next = isChoicePart ? choicesFromRender(choicesRef.current, data.choices ?? []) : null;
      if (next) {
        choicesRef.current = next;
        setChoices(next);
      }
      const r = respRef.current;
      if (r?.node && r.node.render_id === renderId) {
        const updated = {
          ...r,
          node: { ...r.node, glossary: fresh.length ? fresh : r.node.glossary, choices: next ?? r.node.choices },
        };
        respRef.current = updated;
        setResp(updated);
      }
      addHeard(fresh);
    };
    /**
     * Still `writing` after 45 s (or a failure while writing): `GET saves` once. The part ended there ⇒ go on from it;
     * another part ⇒ that part; still being written ⇒ `'again'` (one more minute of GET renders when allowed).
     * "Ended": a choice part has its choices; a part without choices is ended only when one more GET renders says it
     * is complete (#302 review R1-1: a save cannot tell a narration part still being written from a finished one).
     */
    const askSave = async (): Promise<'again' | 'stop'> => {
      const sv = await getRadioSave(saveId);
      if (!live) return 'stop';
      if (!sv?.success || !sv.data) {
        if (sv && radioAccessOf(sv) === 'closed') routerRef.current.replace(closedHref);
        else setLoad({ state: 'missing' });
        return 'stop';
      }
      const n = sv.data.node;
      if (!n || n.render_id !== renderId) {
        accept(sv.data, { restart: true });
        return 'stop';
      }
      if (n.node_type !== 'choice') {
        // A save carries no `state`, and a part without choices looks the same written or not: ask GET renders once
        // more and take it as ended only when that answer says complete (no `state`, or `done`).
        const re = await getRadioRender(renderId, voiceId);
        if (!live) return 'stop';
        if (!re?.success || !re.data || re.data.state === 'writing') return 'again';
        const data = re.data;
        setSegments((prev) => mergeRenderSegments(prev, data.segments, data.state != null));
        finish(data);
        setPartOpen(false);
        return 'stop';
      }
      if ((n.choices?.length ?? 0) === 0) return 'again';
      setSegments((prev) => mergeRenderSegments(prev, n.segments ?? [], true));
      finish({ choices: (n.choices ?? []).map((c) => ({ choice_id: c.choice_id, label: c.label, audio_url: c.audio_url })), glossary: n.glossary });
      setPartOpen(false);
      return 'stop';
    };
    void (async () => {
      let complete = 0; // answers that said the part is complete: the 10-request cap counts these
      let writingSeen = false;
      let writingUntil = arrived + RENDER_WRITING_WAIT_MS;
      let extraMinute = false;
      for (let i = 0; live; i += 1) {
        if (i > 0) await sleep(RENDER_POLL_INTERVAL_MS);
        if (!live) return;
        const res = await getRadioRender(renderId, voiceId);
        if (!live) return;
        if (!res?.success || !res.data) {
          if (res && radioAccessOf(res) === 'closed') {
            routerRef.current.replace(closedHref);
            return;
          }
          // Not retried; what is still pending has no voice. A part seen being written cannot end on its own here.
          noVoiceForPending();
          if (writingSeen && !extraMinute) {
            if ((await askSave()) === 'again' && live) setLoad({ state: 'missing' });
          } else if (writingSeen) {
            setLoad({ state: 'missing' });
          } else {
            setPartOpen(false);
          }
          return;
        }
        const data = res.data;
        const writing = data.state === 'writing';
        setSegments((prev) => mergeRenderSegments(prev, data.segments, data.state != null));
        const byChoice = new Map((data.choices ?? []).map((c) => [c.choice_id, c.audio_url]));
        setChoices((prev) =>
          writing ? [] : prev.map((c) => (byChoice.get(c.choice_id) ? { ...c, audio_url: byChoice.get(c.choice_id) } : c))
        );
        if (writing) {
          writingSeen = true;
          if (Date.now() < writingUntil) continue;
          if (extraMinute) {
            setLoad({ state: 'missing' });
            return;
          }
          if ((await askSave()) === 'stop' || !live) return;
          extraMinute = true;
          writingUntil = Date.now() + RENDER_WRITING_EXTRA_MS;
          continue;
        }
        if (data.state === 'done') finish(data);
        setPartOpen(false);
        complete += 1;
        if (!data.segments.some(stillPending)) return;
        if (complete >= RENDER_POLL_LIMIT) break;
      }
      if (live) noVoiceForPending();
    })();
    return () => {
      live = false;
    };
    // Only a new answer carrying a part restarts this, not each merged answer for the same part.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderId, voiceId, answerCount]);

  // The play queue: the part's sentences, then the host reading the choices.
  const segLen = segments.length;
  const sentences: PlayableSentence[] = useMemo(
    () => [
      ...segments.map((s) => ({ seq: s.seq, text: s.text, audioUrl: s.audio_url ?? null, durationMs: s.duration_ms ?? null, pending: s.pending })),
      ...choices.map((c, i) => ({ seq: CHOICE_SEQ_BASE + i, text: `${c.key}. ${c.label ?? ''}`, audioUrl: c.audio_url ?? null })),
    ],
    [segments, choices]
  );
  const captions = useMemo(() => sentences.slice(0, segLen), [sentences, segLen]);

  // ── voice: what may happen right now ──────────────────────────────────────────────────────────
  const regionOff = asrOff || (home ? home.availability?.asr === false : false);
  const micUnavailable: 'region' | 'blocked' | 'no_device' | 'tap_only' | null = regionOff
    ? 'region'
    : blocked
      ? 'blocked'
      : noDevice
        ? 'no_device'
        : listenOn === false
          ? 'tap_only'
          : null;
  // The voice failed for the whole part (When something does not work): no choices were read aloud,
  // so the listen window does not open by itself; the microphone still works when tapped.
  const partSilent = segments.length > 0 && segments.every((s) => !s.audio_url && !s.pending);
  const voiceRef = useRef({ listenOn, micUnavailable, inFlight, paused, care, partSilent });
  voiceRef.current = { listenOn, micUnavailable, inFlight, paused, care, partSilent };

  const onRecordedRef = useRef<(audio: Blob, durationMs: number, mime: string) => void>(() => undefined);
  const onSilenceRef = useRef<() => void>(() => undefined);
  const mic = useRadioMic({
    onRecorded: (a, d, m) => onRecordedRef.current(a, d, m),
    onSilence: () => onSilenceRef.current(),
  });
  const micRef = useRef(mic);
  micRef.current = mic;

  const noteOpen = useCallback((r: RadioMicOpen, fromTap: boolean) => {
    if (r === 'blocked') {
      setBlocked(true);
      if (fromTap) setHelpOpen(true); // the help only ever opens on the user's tap
    } else if (r === 'no_device') {
      setNoDevice(true);
      if (fromTap) toastRef.current(tRef.current('mic.noDevice'));
    } else {
      setBlocked(false);
    }
  }, []);

  /** The listen window opens only when every condition in Voice · The listen window holds. */
  const openWindow = useCallback(async () => {
    const v = voiceRef.current;
    const r = respRef.current;
    if (v.listenOn !== true || v.micUnavailable || v.inFlight || v.paused || v.care || v.partSilent) return;
    if (!tappedHere.current || tapOnlyHere.current) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (!r?.listen_window_ms) return; // "Listen at choices" off on the server, or no window offered
    spokenAt.current = null;
    noteOpen(await micRef.current.open({ windowMs: r.listen_window_ms }), false);
  }, [noteOpen]);

  const onNodeDone = useCallback(() => {
    const n = respRef.current?.node;
    if (n) trackRadioEvent('node_finished', { saveId }, { node_id: n.node_id, render_id: n.render_id ?? null });
    if (n?.node_type === 'narration') {
      void sendTurnRef.current({ kind: 'command', command: 'advance' });
      return;
    }
    if (n?.node_type !== 'choice') return;
    const v = voiceRef.current;
    // Explain first, then ask: the first choice point, when the user has never chosen.
    if (v.listenOn === null && !v.micUnavailable && !consentAsked.current) {
      consentAsked.current = true;
      setConsentOpen(true);
      return;
    }
    void openWindow();
  }, [openWindow, saveId]);

  // `player_left.listened_ms` (KAZI-1255): audio that actually played on this visit, parts and answers alike.
  const listenedMs = useRef(0);
  const addListened = useCallback((ms: number) => {
    listenedMs.current += ms;
  }, []);
  const player = useSentencePlayer({
    sentences,
    speed,
    autoplay: true,
    onDone: onNodeDone,
    partKey: answerCount,
    onPlayed: addListened,
    preroll: mustLabel ? AIGC_MORSE_URL : null,
    hold: labelUnknown,
    more: partOpen,
  });
  const playerRef = useRef(player);
  playerRef.current = player;

  // Speed changes (control, "slower" / "faster") are reported as `speed_changed`.
  const speedRef = useRef(speed);
  speedRef.current = speed;
  // "slower" / "normal speed" said aloud: applied at once and reported; the saved position is not changed.
  const changeSpeed = useCallback(
    (to: PlayerSpeed) => {
      if (to !== speedRef.current) trackRadioEvent('speed_changed', { saveId }, { from: speedRef.current, to });
      slideSpeed(to);
    },
    [saveId, slideSpeed]
  );
  // The slider: when the listener lets go, the position is saved and reported once.
  const commitSpeed = useCallback(
    (from: PlayerSpeed, to: PlayerSpeed) => {
      saveSpeed(to);
      trackRadioEvent('speed_changed', { saveId }, { from, to });
    },
    [saveId, saveSpeed]
  );

  // Playback events (Data · Playback events): sent while here, and `player_left` as the user leaves.
  useRadioEvents(ready && authenticated);
  const leftAt = useRef<{ node_id: string; seq: number } | null>(null);
  const nowAt = respRef.current?.node && segments[Math.min(player.index, Math.max(0, segments.length - 1))];
  leftAt.current = respRef.current?.node && nowAt ? { node_id: respRef.current.node.node_id, seq: nowAt.seq } : leftAt.current;
  useEffect(() => {
    let sent = false;
    const leave = () => {
      if (sent || !leftAt.current) return;
      sent = true;
      sendPlayerLeft(
        { saveId },
        { ...leftAt.current, offset_ms: playerRef.current.offsetMs(), listened_ms: Math.round(listenedMs.current) }
      );
    };
    // Closing the tab never unmounts the player: `pagehide` is the only moment that remains.
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [saveId]);
  // Declared after the player, so it runs after the player's own "start the part" effect.
  useEffect(() => {
    if (resumeAt.current == null) return;
    const i = resumeAt.current;
    resumeAt.current = null;
    if (i < sentences.length) playerRef.current.playFrom(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answerCount]);


  // The header shows the story's name (Player · Layout). A story just started may not be in the
  // cached radio home yet: read it again once.
  const savedStory = home?.continue_listening?.find((x) => x.save_id === saveId) ?? null;
  const storyTitle = savedStory?.title ?? null;
  const askedHomeAgain = useRef(false);
  useEffect(() => {
    if (home && !storyTitle && !askedHomeAgain.current) {
      askedHomeAgain.current = true;
      void refreshHome();
    }
  }, [home, storyTitle, refreshHome]);
  // Player · Now playing (Personal radio 0.35): "the choice the listener is heading to" comes from the save
  // (`choices_made + 1`); the turn answer does not carry it, so the home is read again when the story moves to a
  // new part (#321 review R1 small 3), and the line follows the listener instead of going stale.
  const nodeId = resp?.node?.node_id ?? null;
  const lastNodeForProgress = useRef<string | null>(null);
  useEffect(() => {
    if (!nodeId) return;
    if (lastNodeForProgress.current !== null && lastNodeForProgress.current !== nodeId) void refreshHome();
    lastNodeForProgress.current = nodeId;
  }, [nodeId, refreshHome]);

  const atChoicePoint = () => respRef.current?.node?.node_type === 'choice' && playerRef.current.done;
  const readChoicesAgain = useCallback(() => playerRef.current.playFrom(segLen), [segLen]);

  // The host's answer to a question (or "who are you"), then the story carries on.
  const onAnswerDone = useCallback(() => {
    setAnswer(null);
    if (respRef.current?.node?.node_type === 'choice' && playerRef.current.done) void openWindow();
    else playerRef.current.play();
  }, [openWindow]);
  const answerSentences: PlayableSentence[] = useMemo(
    () => // The contract's answer sentences carry no audio yet: each is a reading pause.
      (answer?.segments ?? []).map((s) => ({ seq: s.seq, text: s.text, audioUrl: null })),
    [answer]
  );
  const answerPlayer = useSentencePlayer({
    sentences: answerSentences,
    speed,
    autoplay: true,
    onDone: onAnswerDone,
    partKey: answer?.key,
    onPlayed: addListened,
  });

  // KAZI-1212 (Player · Background music): one random track per visit, looped under the voice from the
  // first sentence that has audio (after the AI rhythm); it pauses when the user pauses and while the
  // microphone records, and carries on between parts and at choice points. Never in Live Room.
  const voicePlaying = player.playing || answerPlayer.playing;
  useEffect(() => {
    if (voicePlaying) setUserPaused(false);
  }, [voicePlaying]);
  useBgm({
    enabled: !!home && home.prefs?.bgm_on !== false,
    levelDb: home?.prefs?.bgm_level,
    sessionKey: saveId,
    voiced: player.playing && !player.prerolling && !!sentences[player.index]?.audioUrl,
    held: userPaused || paused || !!care || mic.state === 'recording' || resp?.node?.node_type === 'ending',
  });

  /** Back to where the user was before they spoke. */
  const carryOn = useCallback(() => {
    if (atChoicePoint()) void openWindow();
    else if (wasPlaying.current) playerRef.current.play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openWindow]);

  const pauseForNoResponseRef = useRef<() => void>(() => undefined);
  const showLine = (text: string | null | undefined, sticky = false) =>
    setVoiceLine({ text: text ?? null, sticky, key: Date.now() });

  /** What an answer asks the player to do (Notices; Voice · What the user can say). */
  const afterAnswer = useCallback(
    (next: RadioPlayerResponse, spoken: boolean, movedOn: boolean) => {
      const n = next.notice ?? null;
      if (n?.code === 'input_self_harm') {
        setCare(n);
        setPaused(true);
        playerRef.current.pause();
        return;
      }
      if (n?.kind === 'paused') {
        setPaused(true);
        playerRef.current.pause();
        return;
      }
      if (movedOn) return; // the new part plays from its first sentence
      // Limit: the card waits for the user; closing it carries the story on (onNoticeClose).
      if (n?.kind === 'quota') return;
      if (n?.kind === 'retry') {
        if (n.code === 'input_blocked') {
          // Can't take that: no strike; at a choice point the window reopens without reading again.
          showLine(n.text);
          if (atChoicePoint()) void openWindow();
          else if (wasPlaying.current) playerRef.current.play();
        } else if (n.code === 'voice_unrecognized') {
          // Tap instead: stays until the user taps or the story moves on; no listen window here.
          showLine(n.text, true);
          tapOnlyHere.current = true;
        } else {
          // Not understood: at a choice point it is a strike; during narration the player waits.
          showLine(n.text);
          if (atChoicePoint()) {
            strikes.current += 1;
            if (strikes.current >= 2) pauseForNoResponseRef.current();
            else readChoicesAgain();
          }
        }
        return;
      }
      switch (appCommandOf(next.parsed)) {
        case 'repeat':
          if (atChoicePoint()) readChoicesAgain();
          else playerRef.current.repeat();
          return;
        case 'slower':
          changeSpeed(0.75);
          carryOn();
          return;
        case 'faster':
          changeSpeed(1);
          carryOn();
          return;
        case 'pause':
          setUserPaused(true);
          playerRef.current.pause();
          return;
        case 'resume':
          if (atChoicePoint()) readChoicesAgain();
          else playerRef.current.play();
          return;
        case 'save':
          toastRef.current(tRef.current('player.saved'));
          // A tapped Save never stopped the voice; a spoken one goes back to where the user was.
          if (spoken) carryOn();
          return;
        case 'exit':
          routerRef.current.push(backHref);
          return;
        default:
          break;
      }
      if (next.answer?.segments?.length) {
        setAnswer({ segments: next.answer.segments, key: Date.now() });
        return;
      }
      if (spoken && !next.node) carryOn();
    },
    [openWindow, readChoicesAgain, carryOn, backHref, changeSpeed]
  );

  /** One turn: busy answers resend the same turn (same `turn_id` and version), at most 5 times. */
  const runTurn = useCallback(
    async (post: PostTurn, spoken: boolean, retry?: { turnId: string; version: number }) => {
      const current = respRef.current;
      if (!current?.save_version && current?.save_version !== 0) return;
      const turnId = retry?.turnId ?? newRadioRequestId('turn');
      const version = retry?.version ?? current.save_version;
      setInFlight(true);
      setFailedTurn(null);
      for (let busy = 0; busy <= TURN_BUSY_LIMIT; busy += 1) {
        const res = await post(turnId, version);
        if (res.success && res.data) {
          setInFlight(false);
          afterAnswer(res.data, spoken, accept(res.data));
          return;
        }
        if (res.status === 503 && res.errorCode === 'busy' && busy < TURN_BUSY_LIMIT) {
          await sleep(Math.max(1, res.retryAfter ?? 1) * 1000);
          continue;
        }
        setInFlight(false);
        if (closedOrMissing(res.status, res.errorCode, radioAccessOf(res))) return;
        if (res.status === 409 && (res.errorCode === 'save_conflict' || res.errorCode === 'save_inactive')) {
          // The story moved on elsewhere: the server's version wins; what was said or tapped is dropped.
          toastRef.current(tRef.current('notice.synced'));
          await reload();
          return;
        }
        if (spoken && res.status === 503 && res.errorCode === 'feature_disabled_in_region') {
          // No voice input in the region: for the rest of the session, choices are tapped.
          setAsrOff(true);
          voiceRef.current = { ...voiceRef.current, micUnavailable: 'region' };
          toastRef.current(tRef.current('mic.regionDisabled'));
          carryOn();
          return;
        }
        setFailedTurn({ turnId, version, post, spoken });
        return;
      }
    },
    [accept, afterAnswer, closedOrMissing, reload, carryOn]
  );

  const sendTurn = useCallback(
    (input: RadioTurnInput) => runTurn((turnId, version) => postRadioTurn(saveId, turnId, version, input), false),
    [runTurn, saveId]
  );
  const sendTurnRef = useRef(sendTurn);
  sendTurnRef.current = sendTurn;

  pauseForNoResponseRef.current = () => {
    strikes.current = 0;
    void sendTurn({ kind: 'command', command: 'pause', reason: 'no_response' });
  };

  onSilenceRef.current = () => {
    // Two-strike rule: the first silence reads the choices again; the second pauses the story.
    strikes.current += 1;
    if (strikes.current >= 2) pauseForNoResponseRef.current();
    else readChoicesAgain();
  };

  onRecordedRef.current = (audio, durationMs, mime) => {
    const position = spokenAt.current;
    const fileName = recordingFileName(mime);
    void runTurn(
      (turnId, version) => postRadioTurnAudio(saveId, { turnId, saveVersion: version, position }, audio, durationMs, fileName),
      true
    );
  };

  // While a request is in flight: after 10 seconds `states.slow` appears.
  useEffect(() => {
    if (!inFlight) {
      setSlow(false);
      return;
    }
    const id = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(id);
  }, [inFlight]);

  // "Not understood" and "Can't take that" go after 3 seconds; "Tap instead" stays.
  useEffect(() => {
    if (!voiceLine || voiceLine.sticky) return;
    const id = setTimeout(() => setVoiceLine(null), VOICE_LINE_MS);
    return () => clearTimeout(id);
  }, [voiceLine]);

  // The microphone never stays open while the screen cannot be seen.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') micRef.current.cancel();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  /** Saves "Listen at choices" (`PATCH prefs`); busy is resent, at most 5 times. */
  const saveListen = useCallback(async (on: boolean, previous: boolean | null | undefined) => {
    for (let busy = 0; busy <= PREFS_BUSY_LIMIT; busy += 1) {
      const res = await patchRadioPrefs({ listen_window_on: on });
      if (res.success) return;
      if (res.status === 503 && res.errorCode === 'busy' && busy < PREFS_BUSY_LIMIT) {
        await sleep(Math.max(1, res.retryAfter ?? 1) * 1000);
        continue;
      }
      break;
    }
    toastRef.current(tRef.current('settings.saveFailed'));
    setListenOn(previous ?? null);
  }, []);

  const onConsentAllow = async () => {
    tappedHere.current = true;
    setConsentOpen(false);
    const previous = listenOn;
    setListenOn(true);
    voiceRef.current = { ...voiceRef.current, listenOn: true };
    void saveListen(true, previous);
    // Only now is the system asked, in the same tap, so the listen window can hear. A part whose
    // voice failed opens no window: the choice is saved, and the microphone works when tapped.
    if (partSilent) return;
    const windowMs = respRef.current?.listen_window_ms ?? DEFAULT_LISTEN_WINDOW_MS;
    spokenAt.current = null;
    noteOpen(await mic.open({ windowMs }), false);
  };

  const onConsentDeny = () => {
    setConsentOpen(false);
    const previous = listenOn;
    setListenOn(false);
    void saveListen(false, previous);
    showLine(t('mic.denied'));
  };

  const onMicTap = async () => {
    // The AI marker cannot be cut short (「放完才能录音」, user 2026-11-10): the microphone waits for it.
    if (player.prerolling) return;
    tappedHere.current = true;
    if (inFlight) return; // taps while working are ignored, never queued
    if (mic.state === 'window') {
      mic.record();
      return;
    }
    if (mic.state !== 'idle') return;
    if (micUnavailable === 'region') {
      showToast(t('mic.regionDisabled'));
      return;
    }
    if (micUnavailable === 'no_device') {
      showToast(t('mic.noDevice'));
      return;
    }
    // Ready, tap-only (asks: the user's own action) or blocked (tries again; the help if still blocked).
    wasPlaying.current = player.playing || answerPlayer.playing;
    if (player.playing && node) {
      // `radio_interrupted`: the user tapped the microphone while the host was talking.
      const before = segments.slice(0, Math.min(player.index, segLen)).reduce((ms, x) => ms + (x.duration_ms ?? 0), 0);
      trackRadioEvent('radio_interrupted', { saveId }, { node_id: node.node_id, position_ms: before + player.offsetMs() });
    }
    const idx = player.index;
    spokenAt.current = !player.done && idx < segLen && segments[idx] ? { seq: segments[idx].seq } : null;
    player.pause();
    answerPlayer.pause();
    const r = await mic.open();
    noteOpen(r, true);
    if (r !== 'ok' && wasPlaying.current) player.play();
  };

  const onMicCancel = () => {
    mic.cancel();
    carryOn();
  };

  const onChoice = (choiceId: string) => {
    tappedHere.current = true;
    mic.cancel(); // tapping a choice while recording discards the recording and sends the tap
    setVoiceLine(null);
    setPaused(false);
    player.pause();
    void sendTurn({ kind: 'choice', choice_id: choiceId });
  };

  const onContinue = () => {
    tappedHere.current = true;
    setPaused(false);
    setCare(null);
    strikes.current = 0;
    voiceRef.current = { ...voiceRef.current, paused: false, care: null };
    if (atChoicePoint()) readChoicesAgain();
    else player.play();
  };

  /**
   * Asking a question (Player · Asking a question): a long press on a sentence asks the host to
   * explain it. The voice pauses; the answer plays; then the story carries on from where it stopped.
   */
  const onExplain = (i: number) => {
    tappedHere.current = true;
    if (inFlight || !segments[i]) return;
    mic.cancel();
    wasPlaying.current = true;
    player.pause();
    answerPlayer.pause();
    setVoiceLine(null);
    void sendTurn({ kind: 'text', text: explainQuestion(t('player.explain'), segments[i].text), position: { seq: segments[i].seq } });
  };

  /** Closing a notice card goes back to where the user was; after a question, the story carries on. */
  const onNoticeClose = () => {
    const wasQuestion = notice?.kind === 'quota';
    setNotice(null);
    if (wasQuestion) carryOn();
  };

  const onPlay = () => {
    tappedHere.current = true;
    mic.cancel();
    if (paused) onContinue();
    else player.play();
  };

  const back =
    from === 'studio' ? (
      <BackLink tone="radio" href={studioHref} label={tNav('studio')} />
    ) : (
      <BackLink tone="radio" href={radioHomeHref(locale)} label={tStudio('sections.radio')} />
    );

  if (load.state === 'loading') {
    return (
      <PlayerShell back={back} title="" aigcLabel={aigcLabel}>
        <div aria-busy="true" className="flex flex-col gap-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-10 animate-pulse rounded-lg bg-radio-surface-raised" />
          ))}
        </div>
      </PlayerShell>
    );
  }
  if (load.state === 'missing' || load.state === 'error' || !node) {
    return (
      <PlayerShell back={back} title="" aigcLabel={aigcLabel}>
        <div data-testid="radio-story-missing" className="flex flex-col items-start gap-3 py-6">
          <p className="text-sm text-radio-secondary">{load.state === 'error' ? t('offline') : t('contentMissing')}</p>
          {load.state === 'error' ? (
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="rounded-lg border border-radio-surface-raised px-3 py-1.5 text-sm">
              {tStates('retry')}
            </button>
          ) : (
            <Link href={radioHomeHref(locale)} className="text-sm text-radio-progress underline">
              {t('summary.home')}
            </Link>
          )}
        </div>
      </PlayerShell>
    );
  }

  const allSilent = captions.length > 0 && captions.every((s) => !s.audioUrl && !s.pending);
  const ended = node.node_type === 'ending';
  const readingChoice = player.playing && player.index >= segLen ? player.index - segLen : -1;
  const micOn = mic.state === 'window' || mic.state === 'recording';
  const platform =
    typeof navigator !== 'undefined'
      ? blockedHelpPlatform(navigator.userAgent, { telegram: isTelegramWebApp(), maxTouchPoints: navigator.maxTouchPoints })
      : 'desktop';

  return (
    <div
      className="h-full"
      onPointerDownCapture={() => (tappedHere.current = true)}
      onKeyDownCapture={() => (tappedHere.current = true)}
    >
      <PlayerShell
        back={back}
        aigcLabel={aigcLabel}
        title={storyTitle ?? t('player.title')}
        nowPlaying={{
          kind: 'story',
          detail: savedStory ? t('studio.progress', { n: radioChoiceNumber(savedStory.choices_made) }) : null,
          // KAZI-1513: the save's story cover, as on its card; the badge follows the audio label's rule.
          // #322 R1 ②: a story just started from its card is not in `continue_listening` yet; the home recorded which
          // story it was (the player's own answers carry no story id).
          src: savedStory?.cover_url ?? home?.stories?.find((x) => x.story_id === (savedStory?.story_id ?? storyOfRadioSave(saveId)))?.cover_url ?? null,
          aiBadge: mustLabel,
          aiBadgeLabel: t('player.aigcCover'),
        }}
        action={
          <div className="relative">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-label={t('player.more')}
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              data-testid="radio-player-more"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-radio-secondary hover:bg-radio-surface-raised"
            >
              <MoreHorizontal className="h-5 w-5" aria-hidden />
            </button>
            {moreOpen ? (
              <div role="menu" className="absolute right-0 z-20 mt-1 w-40 rounded-xl border border-radio-surface-raised bg-radio-surface py-1 shadow-lg" data-testid="radio-player-menu">
                <Link
                  role="menuitem"
                  href={radioSettingsHref(locale, { saveId, from })}
                  onClick={() => {
                    // Opening settings leaves the player; Back resumes from this sentence.
                    if (node) rememberPlace(saveId, node.node_id, Math.min(player.index, Math.max(0, segLen - 1)));
                  }}
                  data-testid="radio-player-settings"
                  className="block px-4 py-2 text-sm text-radio-text hover:bg-radio-surface-raised"
                >
                  {t('settings.title')}
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  disabled={inFlight}
                  onClick={() => {
                    setMoreOpen(false);
                    void sendTurn({ kind: 'command', command: 'save' });
                  }}
                  data-testid="radio-player-save"
                  className="block w-full px-4 py-2 text-left text-sm text-radio-text hover:bg-radio-surface-raised disabled:opacity-50"
                >
                  {t('player.save')}
                </button>
              </div>
            ) : null}
          </div>
        }
        footer={
          <div className="flex flex-col items-center gap-3">
            {/* Listening indicator: a pill just above the microphone (Personal radio 0.35). */}
            <ListeningIndicator on={micOn} />
            {!ended ? (
              <MicButton
                state={micButtonState({ mic: mic.state, inFlight, unavailable: micUnavailable !== null })}
                level={mic.level}
                windowMs={resp?.listen_window_ms ?? null}
                choiceCount={choices.length}
                slow={slow}
                onTap={() => void onMicTap()}
                disabled={player.prerolling}
                onDone={mic.done}
                onHoldStart={mic.holdStart}
                onHoldEnd={mic.holdEnd}
                onCancel={onMicCancel}
              />
            ) : null}
            <PlayerControls
              playing={player.playing || answerPlayer.playing}
              disabled={inFlight}
              speed={speed}
              speedLevel={speedLevel}
              onPlay={onPlay}
              onPause={() => {
                setUserPaused(true);
                player.pause();
                answerPlayer.pause();
              }}
              onRepeat={() => {
                const seg = segments[Math.min(player.index, Math.max(0, segLen - 1))];
                if (node && seg) trackRadioEvent('replay', { saveId }, { node_id: node.node_id, seq: seg.seq });
                player.repeat();
              }}
              onSpeed={slideSpeed}
              onSpeedCommit={commitSpeed}
            />
          </div>
        }
      >
        {allSilent ? <p className="mb-3 text-xs text-radio-secondary" data-testid="radio-tts-failed">{t('tts.failed')}</p> : null}
        {paused ? (
          <div role="status" data-testid="radio-paused" className="mb-3 flex items-center justify-between gap-3 rounded-xl bg-radio-surface-raised p-3 text-sm">
            <span>{t('notice.paused')}</span>
            {!care ? (
              <button type="button" onClick={onContinue} className="rounded-lg bg-gradient-to-r from-radio-accent-start to-radio-accent-end ring-2 ring-radio-ring px-3 py-1.5 text-white" data-testid="radio-continue">
                {t('player.continue')}
              </button>
            ) : null}
          </div>
        ) : null}
        <Captions
          sentences={captions}
          activeIndex={Math.min(player.index, Math.max(0, segLen - 1))}
          playing={player.playing && player.index < segLen}
          onExplain={ended ? undefined : onExplain}
          explainDisabled={inFlight}
          glossary={node.glossary ?? []}
        />

        {answer ? <AnswerCaptions sentences={answerSentences} activeIndex={answerPlayer.index} /> : null}

        {care ? <CareCard notice={care} onKeepListening={onContinue} onClose={() => setCare(null)} /> : null}

        {notice ? <NoticeCard notice={notice} onClose={onNoticeClose} /> : null}

        <VoiceLine text={voiceLine?.text ?? null} />

        {consentOpen ? <ConsentCard onAllow={() => void onConsentAllow()} onDeny={onConsentDeny} /> : null}

        {choices.length > 0 ? (
          <div className="mt-4 flex flex-col gap-2" data-testid="radio-choices">
            {choices.map((c, i) => (
              <button
                key={c.choice_id}
                type="button"
                disabled={inFlight}
                onClick={() => onChoice(c.choice_id)}
                aria-label={t('player.choice', { key: c.key, label: c.label ?? '' })}
                data-testid="radio-choice"
                data-reading={i === readingChoice ? 'true' : undefined}
                className={cn(
                  // Look · Choice cards: the card being read aloud is raised with a 2px accent ring.
                  'flex min-h-14 items-center gap-3 rounded-xl border-2 px-4 py-3 text-left hover:border-radio-ring disabled:opacity-60',
                  i === readingChoice ? 'border-radio-ring bg-radio-surface-raised' : 'border-transparent bg-radio-surface'
                )}
              >
                <span className="text-2xl font-bold text-radio-text">{c.key}</span>
                <span className="text-sm text-radio-text">{c.label}</span>
              </button>
            ))}
          </div>
        ) : null}

        {inFlight ? (
          <p className="mt-3 flex items-center gap-2 text-xs text-radio-muted" aria-live="polite">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          </p>
        ) : null}

        {failedTurn ? (
          <div className="mt-3 flex items-center gap-3 text-sm" data-testid="radio-turn-failed">
            <span className="text-radio-recording-ring">{tStates('notSent')}</span>
            <button
              type="button"
              onClick={() => void runTurn(failedTurn.post, failedTurn.spoken, { turnId: failedTurn.turnId, version: failedTurn.version })}
              className="rounded-lg border border-radio-surface-raised px-3 py-1.5"
            >
              {tStates('retry')}
            </button>
          </div>
        ) : null}

        {ended ? <EndingSummary locale={locale} saveId={saveId} glossary={heardGlossary} endingTitle={node.ending?.title ?? null} home={home} /> : null}
      </PlayerShell>
      {helpOpen ? <BlockedHelpDialog platform={platform} onClose={() => setHelpOpen(false)} /> : null}
    </div>
  );
}
