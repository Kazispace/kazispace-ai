'use client';

/**
 * "Play my practice in a row" on History (KAZI-1737; kazispace-ui easy-listening.md, "History" 2): plays
 * the practice the user has done and that is still available, in the list's order, once each, with no
 * questions. While it plays the player shows "2 of 9"; leaving the page stops it. Each practice is one
 * listening session for the AI label: where the label applies, the Morse "AI" plays before it. Events:
 * `replay` when a practice starts, `finished` when it ends, `progress` on pause (the AI sound not counted).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Pause, Play } from 'lucide-react';

import { getFunListeningItem, postFunListeningEvent } from '@/lib/fun-listening/api';
import { AIGC_MORSE_URL } from '@/lib/radio/aigc-morse';
import type { FunListeningEventKind, FunListeningKind } from '@/types/fun-listening';

export interface ReplayEntry {
  itemId: string;
  band: string | null;
  kind: FunListeningKind | null;
}

type Now = { index: number; band: string | null } | null;

export function ReplayAll({ entries, labelled }: { entries: ReplayEntry[]; labelled: boolean }) {
  const t = useTranslations('listening');
  const audio = useRef<HTMLAudioElement | null>(null);
  const morse = useRef<HTMLAudioElement | null>(null);
  const [now, setNow] = useState<Now>(null);
  const [playing, setPlaying] = useState(false);
  const run = useRef(0);
  const nowRef = useRef<Now>(null);
  nowRef.current = now;

  const send = useCallback(
    (kind: FunListeningEventKind) => {
      const current = nowRef.current;
      if (!current) return;
      const entry = entries[current.index];
      const position = Math.round((audio.current?.currentTime ?? 0) * 1000);
      void postFunListeningEvent({ item_id: entry.itemId, band: current.band, kind, position_ms: position });
    },
    [entries]
  );

  const stop = useCallback(() => {
    run.current += 1;
    audio.current?.pause();
    morse.current?.pause();
    setPlaying(false);
    setNow(null);
  }, []);

  const start = useCallback(
    async (index: number) => {
      const token = ++run.current;
      // Skips a practice that can no longer be loaded rather than stopping the whole row.
      for (let i = index; i < entries.length; i += 1) {
        const entry = entries[i];
        const res = await getFunListeningItem(entry.itemId, entry.band);
        if (token !== run.current) return;
        const url = res.success ? res.data?.audio_url : null;
        if (!res.success || !res.data || !url) continue;
        const band = res.data.band_served ?? entry.band;
        setNow({ index: i, band });
        nowRef.current = { index: i, band };
        const el = audio.current ?? new Audio();
        audio.current = el;
        el.src = url;
        const begin = () => {
          if (token !== run.current) return;
          void el.play().then(
            () => {
              setPlaying(true);
              send('replay');
            },
            () => setPlaying(false)
          );
        };
        if (labelled && res.data.kind !== 'dictation') {
          const m = morse.current ?? new Audio(AIGC_MORSE_URL);
          morse.current = m;
          m.currentTime = 0;
          m.onended = begin;
          void m.play().catch(begin);
          setPlaying(true);
        } else {
          begin();
        }
        el.onended = () => {
          if (token !== run.current) return;
          send('finished');
          void start(i + 1);
        };
        return;
      }
      if (token === run.current) stop();
    },
    [entries, labelled, send, stop]
  );

  // Leaving the page stops it.
  useEffect(
    () => () => {
      run.current += 1;
      audio.current?.pause();
      morse.current?.pause();
    },
    []
  );

  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (playing) {
      el.pause();
      morse.current?.pause();
      setPlaying(false);
      send('progress');
    } else {
      void el.play().then(() => setPlaying(true), () => setPlaying(false));
    }
  };

  if (now == null) {
    return (
      <button
        type="button"
        onClick={() => void start(0)}
        data-testid="listening-replay-all"
        className="flex min-h-11 items-center gap-2 self-start rounded-lg border border-radio-muted px-4 text-sm font-medium text-radio-text"
      >
        <Play className="h-4 w-4" aria-hidden />
        {t('history.replayAll')}
      </button>
    );
  }
  return (
    <div className="flex items-center gap-3 rounded-xl bg-radio-surface px-4 py-3" data-testid="listening-replay-player">
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? t('player.pause') : t('player.play')}
        data-testid="listening-replay-toggle"
        className="flex h-11 w-11 items-center justify-center rounded-full bg-radio-surface-raised text-radio-text"
      >
        {playing ? <Pause className="h-5 w-5" aria-hidden /> : <Play className="h-5 w-5" aria-hidden />}
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-radio-text" data-testid="listening-replay-progress">
          {t('history.replayProgress', { current: now.index + 1, total: entries.length })}
        </p>
        {labelled ? <p className="text-xs text-radio-muted">{t('player.aigcLabel')}</p> : null}
      </div>
    </div>
  );
}
