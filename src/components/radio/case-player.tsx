'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';

import { BackLink } from '@/components/navigation/back-link';
import { Captions, PlayerControls, PlayerShell } from '@/components/radio/player-parts';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useRadioHome } from '@/hooks/use-radio-home';
import { useSentencePlayer, type PlayableSentence, type PlayerSpeed } from '@/hooks/use-sentence-player';
import { AIGC_MORSE_URL } from '@/lib/radio/aigc-morse';
import { radioAccessOf } from '@/lib/radio/api';
import {
  CASE_CODE_NOT_FOUND,
  getRadioCase,
  putRadioCaseProgress,
  type RadioCase,
  type RadioCaseLine,
} from '@/lib/radio/case-api';
import {
  canResumeCase,
  caseNode,
  chooseCase,
  linesDone,
  resumeCase,
  startCase,
  type CaseState,
} from '@/lib/radio/case-machine';
import { isRadioLocale, radioHomeHref } from '@/lib/radio/routes';
import { clampSpeed } from '@/lib/radio/settings';
import { cn } from '@/lib/utils';

type Load =
  | { state: 'loading' }
  | { state: 'ready'; data: RadioCase; key: number }
  | { state: 'missing' }
  | { state: 'error' };

/** A case line as the sentence player plays it: the narrator has no name shown. */
export function casePlayable(line: RadioCaseLine): PlayableSentence {
  return {
    seq: line.seq,
    text: line.text,
    audioUrl: line.audio_url ?? null,
    durationMs: line.duration_ms ?? null,
    ...(line.pause_ms != null ? { pauseMs: line.pause_ms } : {}),
    ...(line.speaker !== 'narrator' && line.name ? { speaker: line.name } : {}),
  };
}

/**
 * A mystery case in the player (KAZI-1705).
 *
 * - The whole case graph comes in one answer, at one level. The level chips ask for another level: the case is
 *   fetched again and starts from the top.
 * - One node at a time goes to the sentence player. A scene goes on by itself; a choice or an accusation shows
 *   its cards once its lines have been heard and waits for a pick; a reveal ends the case.
 * - Speed starts at the answer's `rate` each time a case is loaded. The slider changes this page only: nothing
 *   is saved to the account or the device, and the rest of the radio keeps its own speed.
 * - Entering a node writes the listener's place (`PUT …/progress`). An answer with `resume` asks "continue or
 *   start over" before anything plays.
 * - AI label: the same rule as the other players (the line under the header, and the Morse "AI" rhythm once
 *   before the first voiced sentence of the visit).
 */
export function CasePlayerScreen({ locale, caseId }: { locale: string; caseId: string }) {
  const t = useTranslations('radio');
  const tStudio = useTranslations('studio');
  const tStates = useTranslations('states');
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const { ready, authenticated } = useAuthReady();
  const { access: homeAccess, home, refresh } = useRadioHome({ enabled: ready && authenticated && isRadioLocale(locale) });
  // The radio home did not answer: label anyway (the same rule as a programme, KAZI-1242).
  const mustLabel = home?.availability?.aigc_label === true || (isRadioLocale(locale) && homeAccess === 'unknown');
  const aigcLabel = mustLabel ? t('player.aigcLabel') : null;
  // Until the region has answered, no voice: a first sentence must not play before the rhythm it may need.
  const labelUnknown = isRadioLocale(locale) && homeAccess === null;

  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // The level asked for with the chips; null ⇒ the server's choice.
  const [askedLevel, setAskedLevel] = useState<string | null>(null);
  // Where the listener is; null while nothing has started (loading, or the continue / start over question).
  const [place, setPlace] = useState<CaseState | null>(null);
  const [speed, setSpeed] = useState<PlayerSpeed>(1);
  const loads = useRef(0);

  useEffect(() => {
    if (!isRadioLocale(locale)) {
      routerRef.current.replace(radioHomeHref(locale));
      return;
    }
    if (!ready || !authenticated) return;
    let live = true;
    setLoad({ state: 'loading' });
    setPlace(null);
    void getRadioCase(caseId, askedLevel).then((res) => {
      if (!live) return;
      if (res.success && res.data) {
        const data = res.data;
        loads.current += 1;
        setLoad({ state: 'ready', data, key: loads.current });
        // Every load starts at this level's speed, whatever the slider was moved to before.
        setSpeed(clampSpeed(data.rate));
        // A level picked here starts from the top; otherwise a stored place is offered first.
        setPlace(askedLevel == null && canResumeCase(data, data.resume) ? null : startCase(data));
        return;
      }
      // A case that is not there has a code of its own; a 404 without it is the radio switched off.
      if (res.status === 404 && res.errorCode === CASE_CODE_NOT_FOUND) setLoad({ state: 'missing' });
      else if (radioAccessOf(res) === 'closed') routerRef.current.replace(radioHomeHref(locale));
      else if (res.status === 409 || res.status === 422) setLoad({ state: 'missing' });
      else setLoad({ state: 'error' });
    });
    return () => {
      live = false;
    };
  }, [locale, caseId, askedLevel, ready, authenticated, attempt]);

  const data = load.state === 'ready' ? load.data : null;
  const loadKey = load.state === 'ready' ? load.key : 0;
  const node = data && place ? caseNode(data, place.nodeId) : null;
  const sentences: PlayableSentence[] = useMemo(() => (node ? node.lines.map(casePlayable) : []), [node]);
  // Captions keep what has been heard: the lines of every node on the path, the current node's last.
  const { heard, offset } = useMemo(() => {
    if (!data || !place) return { heard: [] as PlayableSentence[], offset: 0 };
    const before = place.path.slice(0, -1).flatMap((id) => caseNode(data, id)?.lines ?? []);
    const now = caseNode(data, place.nodeId)?.lines ?? [];
    return { heard: [...before, ...now].map(casePlayable), offset: before.length };
  }, [data, place]);

  const player = useSentencePlayer({
    sentences,
    speed,
    autoplay: true,
    preroll: mustLabel ? AIGC_MORSE_URL : null,
    hold: labelUnknown,
    // A node entered again (a loop in the script, "listen again") plays from its first line again.
    partKey: place ? `${loadKey}:${place.entry}` : undefined,
    onDone: () => {
      if (data) setPlace((s) => (s ? linesDone(data, s) : s));
    },
  });

  // Entering a node writes the listener's place, once per entry. A failed write is left to the next node.
  const wrote = useRef<string | null>(null);
  const wroteAny = useRef(false);
  useEffect(() => {
    if (!data || !place) return;
    const key = `${loadKey}:${place.entry}`;
    if (wrote.current === key) return;
    wrote.current = key;
    wroteAny.current = true;
    void putRadioCaseProgress(caseId, {
      level: data.level,
      scriptChecksum: data.script_checksum,
      nodeId: place.nodeId,
      path: place.path,
    }).catch(() => undefined);
  }, [caseId, data, loadKey, place]);
  // The radio home's cards (in progress, solved) are read again after a visit that wrote something.
  useEffect(
    () => () => {
      if (wroteAny.current) void refresh();
    },
    [refresh]
  );

  const back = <BackLink tone="radio" href={radioHomeHref(locale)} label={tStudio('sections.radio')} />;
  const homeLink = (
    <Link href={radioHomeHref(locale)} className="rounded-lg border border-radio-surface-raised px-4 py-2 text-sm" data-testid="radio-case-home">
      {t('case.backHome')}
    </Link>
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
  if (load.state === 'missing' || load.state === 'error') {
    return (
      <PlayerShell back={back} title="" aigcLabel={aigcLabel}>
        <div data-testid="radio-case-missing" className="flex flex-col items-start gap-3 py-6">
          <p className="text-sm text-radio-secondary">{load.state === 'missing' ? t('case.unavailable') : t('offline')}</p>
          {load.state === 'error' ? (
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="rounded-lg border border-radio-surface-raised px-3 py-1.5 text-sm">
              {tStates('retry')}
            </button>
          ) : (
            homeLink
          )}
        </div>
      </PlayerShell>
    );
  }

  const c = load.data;
  const choosing = place?.phase === 'choosing' && node?.choices?.length ? node : null;
  const accusing = choosing?.type === 'accuse';
  const ended = place && place.phase === 'ended' ? place : null;
  const pickLevel = (level: string) => {
    if (level === c.level) return;
    player.pause();
    setAskedLevel(level);
  };
  const begin = (from: CaseState) => setPlace(from);

  return (
    <PlayerShell
      back={back}
      aigcLabel={aigcLabel}
      title={c.title}
      footer={
        <PlayerControls
          playing={player.playing}
          disabled={!place}
          speed={speed}
          onPlay={player.play}
          onPause={player.pause}
          onRepeat={player.repeat}
          // This page only: not saved to the account, not kept on the device.
          onSpeed={setSpeed}
        />
      }
    >
      <div className="mb-3 flex flex-col gap-2">
        <p className="text-xs text-radio-muted" data-testid="radio-case-series">
          {c.series_title ? `${c.series_title} · ` : ''}
          {t('case.episode', { n: c.episode })}
        </p>
        {c.levels.length > 0 ? (
          <div role="radiogroup" aria-label={t('case.level')} className="flex flex-wrap gap-2" data-testid="radio-case-levels">
            {c.levels.map((level) => (
              <button
                key={level}
                type="button"
                role="radio"
                aria-checked={level === c.level}
                onClick={() => pickLevel(level)}
                data-testid={`radio-case-level-${level}`}
                className={
                  level === c.level
                    ? 'min-h-9 rounded-full bg-gradient-to-r from-radio-accent-start to-radio-accent-end px-3 text-sm text-white ring-2 ring-radio-ring'
                    : 'min-h-9 rounded-full border border-radio-surface-raised bg-radio-surface px-3 text-sm text-radio-text'
                }
              >
                {level}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {!place && c.resume ? (
        <div role="group" aria-label={t('case.resumeQuestion')} className="flex flex-col gap-3 rounded-xl bg-radio-surface p-4" data-testid="radio-case-resume">
          <p className="text-sm text-radio-text">{t('case.resumeQuestion')}</p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => begin(resumeCase(c, c.resume!))}
              data-testid="radio-case-continue"
              className="min-h-9 rounded-lg bg-gradient-to-r from-radio-accent-start to-radio-accent-end px-4 text-sm text-white ring-2 ring-radio-ring"
            >
              {t('case.continue')}
            </button>
            <button
              type="button"
              onClick={() => begin(startCase(c))}
              data-testid="radio-case-start-over"
              className="min-h-9 rounded-lg border border-radio-surface-raised px-4 text-sm text-radio-text"
            >
              {t('case.startOver')}
            </button>
          </div>
        </div>
      ) : null}

      {place ? <Captions sentences={heard} activeIndex={offset + player.index} playing={player.playing} /> : null}

      {choosing ? (
        <div
          className={cn('mt-4 flex flex-col gap-2', accusing ? 'rounded-xl border-2 border-radio-ring p-3' : null)}
          data-testid="radio-choices"
          data-kind={choosing.type}
        >
          <h2 className={cn('text-radio-text', accusing ? 'text-base font-semibold' : 'text-sm text-radio-secondary')} data-testid="radio-case-question">
            {t(accusing ? 'case.accuseTitle' : 'case.chooseTitle')}
          </h2>
          {choosing.choices!.map((choice) => (
            <button
              key={choice.choice_id}
              type="button"
              onClick={() => setPlace((s) => (s ? chooseCase(c, s, choice.choice_id) : s))}
              data-testid="radio-choice"
              className={cn(
                'flex min-h-14 items-center gap-3 rounded-xl border-2 px-4 py-3 text-left text-sm text-radio-text hover:border-radio-ring',
                accusing ? 'border-radio-surface-raised bg-radio-surface-raised font-medium' : 'border-transparent bg-radio-surface'
              )}
            >
              {choice.label}
            </button>
          ))}
        </div>
      ) : null}

      {ended ? (
        <div className="mt-6 flex flex-col items-center gap-3 rounded-xl bg-radio-surface p-4 text-center" data-testid="radio-case-ending" data-ending={ended.ending ?? 'none'}>
          <p className="text-base font-semibold text-radio-text">{t(`case.ending.${ended.ending ?? 'none'}`)}</p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setPlace((s) => startCase(c, s))}
              data-testid="radio-case-again"
              className="rounded-lg bg-gradient-to-r from-radio-accent-start to-radio-accent-end px-4 py-2 text-sm text-white ring-2 ring-radio-ring"
            >
              {t('case.again')}
            </button>
            {homeLink}
          </div>
        </div>
      ) : null}
    </PlayerShell>
  );
}
