'use client';

/**
 * The practice page's player and captions (KAZI-1737; kazispace-ui easy-listening.md, "Practice page" 3–4,
 * "Dictation page" 2, "Look": Player, Current caption; "Accessibility").
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Pause, Play, RotateCcw } from 'lucide-react';

import type { ListeningAudio } from '@/components/listening/use-listening-audio';
import { cn } from '@/lib/utils';
import type { FunListeningSubtitle } from '@/types/fun-listening';

export const PRACTICE_SPEEDS = [0.75, 1, 1.25] as const;
/** A dictation: 0.5×, 0.75× (where it opens) and 1× (dictation redesign, 2026-12-24). */
export const DICTATION_SPEEDS = [0.5, 0.75, 1] as const;
export const DICTATION_START_SPEED = 0.75;

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function ListeningPlayer({
  audio,
  speeds,
  largeBack = false,
  disabled = false,
}: {
  audio: ListeningAudio;
  speeds: readonly number[];
  largeBack?: boolean;
  disabled?: boolean;
}) {
  const t = useTranslations('listening.player');
  const pct = audio.durationMs > 0 ? Math.min(100, (audio.positionMs / audio.durationMs) * 100) : 0;
  return (
    <section className="flex flex-col gap-3 py-3" data-testid="listening-player">
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={disabled}
          onClick={audio.playing ? audio.pause : audio.play}
          aria-label={audio.playing ? t('pause') : t('play')}
          data-testid="listening-play"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-radio-surface-raised text-radio-text disabled:opacity-50"
        >
          {audio.playing ? <Pause className="h-5 w-5" aria-hidden /> : <Play className="h-5 w-5" aria-hidden />}
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={audio.back5}
          aria-label={t('back5')}
          data-testid="listening-back5"
          className={cn(
            'flex shrink-0 items-center justify-center rounded-full text-radio-text disabled:opacity-50',
            largeBack ? 'h-12 w-12' : 'h-11 w-11'
          )}
        >
          <RotateCcw className={largeBack ? 'h-6 w-6' : 'h-5 w-5'} aria-hidden />
        </button>
        <div className="flex flex-1 items-center gap-2 text-xs text-radio-muted">
          <span>{clock(audio.positionMs)}</span>
          <input
            type="range"
            min={0}
            max={Math.max(1, Math.round(audio.durationMs))}
            value={Math.round(audio.positionMs)}
            disabled={disabled}
            onChange={(e) => audio.seek(Number(e.target.value))}
            aria-valuetext={`${clock(audio.positionMs)} / ${clock(audio.durationMs)}`}
            data-testid="listening-progress"
            className="h-1 flex-1 accent-radio-progress"
            style={{ backgroundSize: `${pct}% 100%` }}
          />
          <span>{clock(audio.durationMs)}</span>
        </div>
      </div>
      <div className="flex gap-2" role="group" data-testid="listening-speeds">
        {speeds.map((rate) => (
          <button
            key={rate}
            type="button"
            disabled={disabled}
            aria-pressed={audio.speed === rate}
            aria-label={t('speed', { rate: `${rate}×` })}
            onClick={() => audio.setSpeed(rate)}
            data-testid={`listening-speed-${rate}`}
            className={cn(
              'min-h-9 rounded-full border border-radio-muted px-3 text-xs',
              audio.speed === rate ? 'bg-radio-surface-raised text-radio-text' : 'text-radio-secondary'
            )}
          >
            {rate}×
          </button>
        ))}
      </div>
    </section>
  );
}

/** The index of the caption at a position, or -1. */
export function captionAt(subtitles: FunListeningSubtitle[], positionMs: number): number {
  return subtitles.findIndex((s) => positionMs >= s.start_ms && positionMs < s.end_ms);
}

/**
 * The English, sentence by sentence, the current one highlighted; a tap plays from it. The Chinese is
 * hidden at first and shown for all sentences with `listening.captions.chinese` (no switch when the item has
 * none); the block folds away and comes back.
 */
export function ListeningCaptions({
  subtitles,
  audio,
  showChinese,
  onShowChinese,
  hidden,
}: {
  subtitles: FunListeningSubtitle[];
  audio: ListeningAudio;
  showChinese: boolean;
  onShowChinese: (on: boolean) => void;
  /** Lines already shown elsewhere on the page (a daily quote's own sentence): left out of the list only. */
  hidden?: (s: FunListeningSubtitle) => boolean;
}) {
  const t = useTranslations('listening.captions');
  const [open, setOpen] = useState(true);
  const current = captionAt(subtitles, audio.positionMs);
  const hasChinese = subtitles.some((s) => s.zh);
  if (subtitles.length === 0) return null;
  return (
    <section className="flex flex-col gap-2 py-2" data-testid="listening-captions">
      <div className="flex gap-2">
        {open && hasChinese ? (
          <button
            type="button"
            aria-pressed={showChinese}
            onClick={() => onShowChinese(!showChinese)}
            data-testid="listening-captions-chinese"
            className={cn(
              'min-h-9 rounded-full border border-radio-muted px-3 text-xs',
              showChinese ? 'bg-radio-surface-raised text-radio-text' : 'text-radio-secondary'
            )}
          >
            {t('chinese')}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          data-testid="listening-captions-toggle"
          className="min-h-9 rounded-full border border-radio-muted px-3 text-xs text-radio-text"
        >
          {open ? t('hide') : t('show')}
        </button>
      </div>
      {/* The current caption, announced politely; focus never moves. */}
      <p className="sr-only" aria-live="polite" data-testid="listening-caption-live">
        {current >= 0 ? subtitles[current].en : ''}
      </p>
      {open ? (
        <ol className="flex flex-col gap-1">
          {subtitles.map((s, i) => hidden?.(s) ? null : (
            <li key={s.index}>
              <button
                type="button"
                onClick={() => audio.playRange(s.start_ms, null)}
                aria-current={i === current ? 'true' : undefined}
                data-testid={`listening-caption-${s.index}`}
                className={cn(
                  'w-full rounded-lg px-3 py-2 text-left text-sm',
                  i === current ? 'bg-radio-surface-raised text-radio-text' : 'text-radio-secondary'
                )}
              >
                <span className="block">{s.en}</span>
                {showChinese && s.zh ? <span className="mt-0.5 block text-xs text-radio-muted">{s.zh}</span> : null}
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
