'use client';

import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronRight, Loader2 } from 'lucide-react';

import { BackLink } from '@/components/navigation/back-link';
import { PlayerShell } from '@/components/radio/player-parts';
import { RadioCover, RadioCoverNote } from '@/components/radio/radio-cover';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { RADIO_HOME_KEY } from '@/hooks/use-radio-home';
import { newRadioRequestId } from '@/lib/radio/api';
import {
  LIVE_CODE_REFUSED,
  ackLiveDisclaimer,
  getLiveHome,
  isRadioAudienceCode,
  liveSectionAccessOf,
  sendLiveEnd,
  startLiveSession,
  type LiveSectionAccess,
} from '@/lib/radio/live-api';
import { setStartedLiveSession, unlockLiveAudio } from '@/lib/radio/live-session';
import { useChinaSite } from '@/lib/china-site';
import { useLiveTranslations } from '@/lib/radio/live-copy';
import { isLiveRoomLocale, liveHomeHref, radioLiveHref, radioLivePickerHref } from '@/lib/radio/routes';
import { useUIStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import type { LiveHome, LiveHost, LiveTopic } from '@/types/radio-live';

export const LIVE_HOME_KEY = ['radio-live-home'] as const;

interface LiveHomeState {
  access: LiveSectionAccess;
  home: LiveHome | null;
}

async function fetchLiveHome(): Promise<LiveHomeState> {
  const res = await getLiveHome();
  const access = liveSectionAccessOf(res);
  return { access, home: access === 'shown' && res.data ? res.data : null };
}

/** The topics a host can open, in the server's order (live-room.md, The Live picker). */
export function topicsForHost(topics: LiveTopic[], host: string | null): LiveTopic[] {
  return host ? topics.filter((t) => t.hosts.includes(host)) : [];
}

/**
 * `403 live_refused` hides the Live section for the rest of the visit (live-room.md, Starting a session). Kept
 * here, not in a component, because the answer comes on the picker and the section it hides is on the radio
 * home. A reload is a new visit.
 */
let refusedThisVisit = false;

/** Sessions left open that this visit has already ended: `POST end` goes once, whichever screen saw it first. */
const endedThisVisit = new Set<string>();

/** Tests only: start a new visit. */
export function resetLiveRefused(): void {
  refusedThisVisit = false;
  endedThisVisit.clear();
}

/** `GET live/home`, read fresh on each screen that shows it, plus the one-time end of a session left open. */
function useLiveHome(enabled = true) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: LIVE_HOME_KEY, queryFn: fetchLiveHome, staleTime: 0, retry: false, enabled });
  const home = query.data?.home ?? null;
  const access: LiveSectionAccess | null = query.data?.access ?? (query.isError ? 'error' : null);

  // A session left by a closed tab is ended here rather than resumed: once per visit, not waited for (Ending;
  // #325 review R1 ②: the card and the picker can both see the same id before the server has closed it).
  const openId = home?.open_session_id ?? null;
  useEffect(() => {
    if (openId && !endedThisVisit.has(openId)) {
      endedThisVisit.add(openId);
      sendLiveEnd(openId);
    }
  }, [openId]);

  const reload = () => void queryClient.invalidateQueries({ queryKey: LIVE_HOME_KEY });
  return { home, access, reload, queryClient };
}

function anyTopicIn(home: LiveHome): boolean {
  return home.hosts.some((h) => topicsForHost(home.topics, h.key).length > 0);
}

/**
 * The radio home's Live section (KAZI-1521, D49; kazispace-ui live-room.md 0.15, Radio home: the Live section):
 * one compact card. Title, line, sessions left and "Choose a topic"; the whole card opens the Live picker. The
 * hosts, the topics and Start are on the picker, never here.
 *
 * Shown only while Live Room is on and available here; "off" and "not available here" never draw an entry that
 * does not work.
 */
export function LiveSection({ locale }: { locale: string }) {
  const t = useLiveTranslations();
  const tPlayer = useTranslations('radio.player');
  const tStates = useTranslations('states');
  const ids = useId();
  const { home, access, reload } = useLiveHome();

  if (refusedThisVisit || access === 'hidden') return null;

  if (access === null) {
    return (
      <Frame t={t}>
        <div aria-busy="true" data-testid="radio-live-loading" className="flex items-center gap-3">
          <div className="h-16 w-16 shrink-0 animate-pulse rounded-xl bg-radio-surface-raised" />
          <div className="h-5 w-40 animate-pulse rounded bg-radio-surface-raised" />
        </div>
      </Frame>
    );
  }

  if (access === 'error' || !home) {
    return (
      <Frame t={t}>
        <div data-testid="radio-live-error" className="flex items-center gap-3 text-sm text-radio-secondary">
          <span>{t('unavailable')}</span>
          <button type="button" onClick={reload} className="min-h-11 rounded-lg border border-radio-surface-raised px-3 text-sm hover:bg-radio-surface-raised">
            {tStates('retry')}
          </button>
        </div>
      </Frame>
    );
  }

  if (!anyTopicIn(home)) {
    // live-room.md 0.16: only the action gives way to radio.live.empty; the cover stays, so the card keeps its shape
    // (#326 review R1 ①). Not a tap target: the badge's text is read right after the title instead (ui#118 R1 ②).
    return (
      <Frame
        t={t}
        cover={<RadioCover kind="live" size={64} src={home.cover_url ?? null} aiBadge={home.availability?.aigc_label === true} />}
        note={<RadioCoverNote src={home.cover_url ?? null} aiBadge={home.availability?.aigc_label === true} aiBadgeLabel={tPlayer('aigcCover')} />}
      >
        <p className="text-sm text-radio-secondary" data-testid="radio-live-empty">
          {t('empty')}
        </p>
      </Frame>
    );
  }

  const left = home.sessions_left_today;
  // KAZI-1524 (live-room.md 0.16, D50): the cover beside the title, the size of a story card's. Its badge text joins
  // the card's name after the title only while an image shows where the region labels (RadioCoverNote shares the
  // cover's failed-load state, so a broken image that fell back to the gradient drops it too).
  const cover = home.cover_url ?? null;
  const badge = home.availability?.aigc_label === true;
  const [titleId, noteId, chooseId] = [`${ids}-t`, `${ids}-n`, `${ids}-c`];
  // One tap target (at 0 left too: the topics can be read; Start is disabled on the picker).
  return (
    <Link
      href={radioLivePickerHref(locale)}
      data-testid="radio-home-live"
      aria-labelledby={`${titleId} ${noteId} ${chooseId}`}
      className="flex items-center gap-3 rounded-xl border border-radio-surface-raised bg-radio-surface p-4 hover:bg-radio-surface-raised"
    >
      <RadioCover kind="live" size={64} src={cover} aiBadge={badge} />
      <span className="min-w-0 flex-1">
        <span id={titleId} className="block text-base font-semibold text-radio-text">
          {t('section')}
        </span>
        <span id={noteId}>
          <RadioCoverNote src={cover} aiBadge={badge} aiBadgeLabel={tPlayer('aigcCover')} />
        </span>
        <span className="mt-0.5 block text-sm text-radio-secondary">{t('subtitle')}</span>
        <span className="mt-2 block text-xs text-radio-secondary" data-testid="radio-live-left">
          {left > 0 ? t('left', { n: left }) : t('noneLeft')}
        </span>
      </span>
      <span id={chooseId} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-radio-progress" data-testid="radio-live-choose">
        {t('choose')}
        <ChevronRight className="h-4 w-4" aria-hidden />
      </span>
    </Link>
  );
}

type Pending = { requestId: string; host: string; topicId: string };

/**
 * The Live picker (KAZI-1521, D49; live-room.md 0.15, The Live picker · The disclaimer · Starting a session): a
 * screen of its own with back to the radio home. Reads `GET live/home` again when it opens. When Live Room is
 * now off or not available here (or the radio is closed to the user), it goes back to the radio home, which
 * follows its own rules for that answer.
 */
export function LivePicker({ locale }: { locale: string }) {
  const t = useLiveTranslations();
  const tStudio = useTranslations('studio');
  const tNav = useTranslations('nav');
  const tStates = useTranslations('states');
  // Back to where Live Room's card is: Scenes on the China site (KAZI-1733, D70), else the radio home.
  const chinaSite = useChinaSite();
  const homeHref = liveHomeHref(locale, chinaSite);
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const showToast = useUIStore((s) => s.showToast);
  const { ready, authenticated } = useAuthReady();
  const offered = isLiveRoomLocale(locale);
  const { home, access, reload, queryClient } = useLiveHome(offered && ready && authenticated);

  const [hostKey, setHostKey] = useState<string | null>(null);
  const [topicId, setTopicId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [sheet, setSheet] = useState<'closed' | 'open' | 'saving' | 'failed'>('closed');
  // The request a resend after a network error (or after Agree, for `409 disclaimer_required`) reuses,
  // so a resend never starts a second session. A new choice is a new request.
  const pending = useRef<Pending | null>(null);

  // Back to the radio home, which reads its status again (live-room.md 0.15, The Live picker; #325 review R1 ①):
  // the radio home keeps its read for 15 s, and the answer that sent the user back may be the radio's own `403`
  // (D36/D37), which the home must now show instead of what it had before the picker opened.
  const goHome = () => {
    void queryClient.invalidateQueries({ queryKey: RADIO_HOME_KEY });
    routerRef.current.replace(homeHref);
  };
  const goHomeRef = useRef(goHome);
  goHomeRef.current = goHome;
  // Chinese interface only (KAZI-1442); "off" / "not available here" / the radio closed: back to the radio home.
  const leave = !offered || refusedThisVisit || access === 'hidden';
  useEffect(() => {
    if (leave) goHomeRef.current();
  }, [leave]);

  // One host is always selected: the first, each time the picker opens. The first topic when the host changes.
  const hosts = home?.hosts ?? [];
  const host: LiveHost | null = hosts.find((h) => h.key === hostKey) ?? hosts[0] ?? null;
  const topics = topicsForHost(home?.topics ?? [], host?.key ?? null);
  const topic: LiveTopic | null = topics.find((x) => x.id === topicId) ?? topics[0] ?? null;
  const left = home?.sessions_left_today ?? 0;

  async function start(acked = home?.disclaimer_acked ?? false) {
    if (starting || !host || !topic) return;
    const same = pending.current && pending.current.host === host.key && pending.current.topicId === topic.id;
    const req: Pending = same && pending.current ? pending.current : { requestId: newRadioRequestId('live'), host: host.key, topicId: topic.id };
    pending.current = req;
    if (!acked) {
      setSheet('open');
      return;
    }
    setStarting(true);
    const res = await startLiveSession({ request_id: req.requestId, host: req.host, topic_id: req.topicId });
    setStarting(false);
    if (res.success && res.data) {
      pending.current = null;
      setStartedLiveSession({ session: res.data, host, aigcLabel: home?.availability.aigc_label === true });
      // The Live screen takes the picker's place in history: after a session, back never lands on the topic list
      // (live-room.md 0.15, Screens and back; #325 review R1 ③).
      router.replace(radioLiveHref(locale));
      return;
    }
    if (res.errorCode === 'NETWORK_ERROR') {
      // Kept: the next Start resends the same request.
      showToast(tStates('retry'), 'error');
      return;
    }
    if (res.status === 409 && res.errorCode === 'disclaimer_required') {
      // After Agree, the same request is sent again.
      setSheet('open');
      return;
    }
    pending.current = null;
    if (res.status === 409 && res.errorCode === 'live_daily_limit') {
      showToast(t('noneLeft'));
      reload();
      return;
    }
    if (res.status === 409) {
      // `request_reused`: should not happen. The picker reloads; nothing else is shown.
      reload();
      return;
    }
    if (res.status === 503) {
      // The picker reloads; if Live Room is now unavailable here, it goes back to the radio home.
      showToast(t('unavailable'));
      reload();
      return;
    }
    if (res.status === 403 && res.errorCode === LIVE_CODE_REFUSED) {
      // Back to the radio home, where the Live section stays hidden for the rest of the visit.
      showToast(t('unavailable'));
      refusedThisVisit = true;
      goHome();
      return;
    }
    if (res.status === 403 && isRadioAudienceCode(res.errorCode)) {
      // The radio's rules: the radio home reads them again and follows them.
      goHome();
      return;
    }
    if (res.status === 404) {
      // Live Room was switched off: back to the radio home, where the section is gone.
      void queryClient.invalidateQueries({ queryKey: LIVE_HOME_KEY });
      goHome();
      return;
    }
    // `422 invalid_request` (a bug in the app) and anything else: nothing else changes.
    showToast(t('unavailable'));
  }

  async function agree() {
    setSheet('saving');
    const res = await ackLiveDisclaimer();
    if (!res.success) {
      setSheet('failed');
      return;
    }
    setSheet('closed');
    if (home) queryClient.setQueryData<LiveHomeState>(LIVE_HOME_KEY, { access: 'shown', home: { ...home, disclaimer_acked: true } });
    void start(true);
  }

  const back = (
    <BackLink tone="radio" href={homeHref} label={chinaSite === false ? tStudio('sections.radio') : tNav('scenes')} />
  );
  const ready2 = !leave && access === 'shown' && home;
  const anyTopic = ready2 ? anyTopicIn(home) : false;

  const footer =
    ready2 && anyTopic ? (
      <button
        type="button"
        disabled={left <= 0 || !topic || starting}
        onClick={() => {
          // Inside the tap: the opening may then play at once on the Live screen.
          unlockLiveAudio();
          void start();
        }}
        data-testid="radio-live-start"
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-radio-accent-start to-radio-accent-end ring-2 ring-radio-ring px-5 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
      >
        {starting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        {t('start')}
      </button>
    ) : undefined;

  return (
    <PlayerShell back={back} title={t('section')} footer={footer}>
      <div data-testid="radio-live-picker" className="flex flex-col gap-3">
        {leave ? null : access === null ? (
          <div aria-busy="true" data-testid="radio-live-loading" className="flex flex-col gap-2">
            <div className="h-10 animate-pulse rounded-lg bg-radio-surface-raised" />
            <div className="h-16 animate-pulse rounded-xl bg-radio-surface-raised" />
            <div className="h-16 animate-pulse rounded-xl bg-radio-surface-raised" />
          </div>
        ) : access === 'error' || !home ? (
          <div data-testid="radio-live-error" className="flex items-center gap-3 text-sm text-radio-secondary">
            <span>{t('unavailable')}</span>
            <button type="button" onClick={reload} className="min-h-11 rounded-lg border border-radio-surface-raised px-3 text-sm hover:bg-radio-surface-raised">
              {tStates('retry')}
            </button>
          </div>
        ) : !anyTopic ? (
          <p className="text-sm text-radio-secondary" data-testid="radio-live-empty">
            {t('empty')}
          </p>
        ) : (
          <>
            <p className="text-xs text-radio-secondary" data-testid="radio-live-left">
              {left > 0 ? t('left', { n: left }) : t('noneLeft')}
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('section')}>
              {home.hosts.map((h) => (
                <button
                  key={h.key}
                  type="button"
                  aria-pressed={host?.key === h.key}
                  data-testid="radio-live-host"
                  onClick={() => {
                    setHostKey(h.key);
                    setTopicId(null);
                  }}
                  className={cn(
                    'min-h-11 rounded-full border px-4 text-sm',
                    host?.key === h.key ? 'border-radio-ring bg-radio-surface-raised font-medium text-radio-progress' : 'border-radio-surface-raised bg-radio-surface text-radio-text'
                  )}
                >
                  {h.name}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-2">
              {topics.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={topic?.id === x.id}
                  data-testid="radio-live-topic"
                  onClick={() => setTopicId(x.id)}
                  className={cn(
                    'min-h-11 rounded-xl border p-3 text-left',
                    topic?.id === x.id ? 'border-radio-ring bg-radio-surface-raised' : 'border-radio-surface-raised bg-radio-surface'
                  )}
                >
                  <span className="block text-sm font-semibold text-radio-text">{x.title_zh}</span>
                  <span className="mt-1 block text-xs text-radio-secondary">
                    {t('question')}
                    {': '}
                    <span lang="en">{x.question_en}</span>
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      {sheet !== 'closed' ? (
        <DisclaimerSheet
          state={sheet}
          onAgree={() => {
            unlockLiveAudio();
            void agree();
          }}
          onLater={() => {
            // Nothing is sent; the sheet opens again at the next Start.
            pending.current = null;
            setSheet('closed');
          }}
        />
      ) : null}
    </PlayerShell>
  );
}

function Frame({
  t,
  children,
  cover,
  note,
}: {
  t: ReturnType<typeof useTranslations>;
  children: React.ReactNode;
  cover?: React.ReactNode;
  /** Read right after the title (the cover's AI line, where it applies). */
  note?: React.ReactNode;
}) {
  return (
    <section data-testid="radio-home-live" className="flex items-start gap-3 rounded-xl border border-radio-surface-raised bg-radio-surface p-4">
      {cover}
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div>
          <h2 className="text-base font-semibold text-radio-text">{t('section')}</h2>
          {note}
          <p className="mt-0.5 text-sm text-radio-secondary">{t('subtitle')}</p>
        </div>
        {children}
      </div>
    </section>
  );
}

/**
 * The one-time disclaimer (live-room.md, The disclaimer). The whole text, never cut to "read more";
 * the helpline paragraph stays above the buttons. It takes focus when it opens and gives it back to
 * Start when it closes.
 */
function DisclaimerSheet({
  state,
  onAgree,
  onLater,
}: {
  state: 'open' | 'saving' | 'failed';
  onAgree: () => void;
  onLater: () => void;
}) {
  const t = useLiveTranslations('disclaimer');
  const tLive = useLiveTranslations();
  const tStates = useTranslations('states');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => back?.focus?.();
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 sm:items-center">
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="radio-live-disclaimer-title"
        data-testid="radio-live-disclaimer"
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-radio-surface p-5 outline-none sm:rounded-2xl"
      >
        <h2 id="radio-live-disclaimer-title" className="text-base font-semibold">
          {t('title')}
        </h2>
        <p className="mt-3 text-sm text-radio-text">{t('what')}</p>
        <p className="mt-2 text-sm text-radio-text">{t('not')}</p>
        <p className="mt-2 text-sm font-medium text-radio-text" data-testid="radio-live-disclaimer-help">
          {t('help')}
        </p>
        {state === 'failed' ? (
          // The acknowledgement failed: the sheet stays, nothing starts.
          <div role="alert" className="mt-3 flex items-center gap-3 text-sm text-radio-recording-ring" data-testid="radio-live-disclaimer-error">
            <span>{tLive('unavailable')}</span>
            <button type="button" onClick={onAgree} className="min-h-11 rounded-lg border border-radio-recording-ring px-3 text-sm">
              {tStates('retry')}
            </button>
          </div>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onLater} data-testid="radio-live-disclaimer-later" className="min-h-11 rounded-lg border border-radio-surface-raised px-4 text-sm">
            {t('later')}
          </button>
          <button
            type="button"
            disabled={state === 'saving'}
            onClick={onAgree}
            data-testid="radio-live-disclaimer-agree"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-gradient-to-r from-radio-accent-start to-radio-accent-end ring-2 ring-radio-ring px-4 text-sm font-medium text-white disabled:opacity-60"
          >
            {state === 'saving' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {t('agree')}
          </button>
        </div>
      </div>
    </div>
  );
}
