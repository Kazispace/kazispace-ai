'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';

import type { PlayableSentence, PlayerSpeed } from '@/hooks/use-sentence-player';
import type { RadioGlossaryItem } from '@/types/radio';
import { clampSpeed, SPEED_MAX, SPEED_MIN, SPEED_STEP } from '@/lib/radio/settings';
import { RadioCover, type RadioCoverKind } from '@/components/radio/radio-cover';
import { RADIO_PAGE } from '@/lib/radio/theme';
import { cn } from '@/lib/utils';

type Piece = { text: string; term?: RadioGlossaryItem };

/**
 * Phrases (Player · Layout): each key phrase is marked the first time it appears in a sentence. Matching
 * ignores case; a longer phrase wins over a shorter one inside it; pieces never overlap.
 */
export function splitPhrases(text: string, glossary: RadioGlossaryItem[]): Piece[] {
  const lower = text.toLowerCase();
  const hits: { start: number; end: number; term: RadioGlossaryItem }[] = [];
  const terms = [...glossary].filter((g) => g.term && g.term.trim()).sort((a, b) => b.term.length - a.term.length);
  for (const g of terms) {
    const at = lower.indexOf(g.term.toLowerCase());
    if (at < 0) continue;
    const end = at + g.term.length;
    if (hits.some((h) => at < h.end && end > h.start)) continue;
    hits.push({ start: at, end, term: g });
  }
  hits.sort((a, b) => a.start - b.start);
  const out: Piece[] = [];
  let pos = 0;
  for (const h of hits) {
    if (h.start > pos) out.push({ text: text.slice(pos, h.start) });
    out.push({ text: text.slice(h.start, h.end), term: h.term });
    pos = h.end;
  }
  if (pos < text.length) out.push({ text: text.slice(pos) });
  return out;
}

/** How long a press on a sentence must last to open its menu. */
export const LONG_PRESS_MS = 500;

/**
 * Captions (personal-radio.md, Player · Layout): every sentence of the part, the one being spoken
 * highlighted, the ones already played kept above it. The view follows the voice but stops following
 * for 5 s after the user scrolls it.
 *
 * With `onExplain`, a long press on a sentence (right-click on desktop, or the keyboard's menu key)
 * opens a menu with `radio.player.explain`: it asks the host to explain that sentence.
 */
export function Captions({
  sentences,
  activeIndex,
  playing,
  onExplain,
  explainDisabled,
  glossary,
}: {
  sentences: PlayableSentence[];
  activeIndex: number;
  playing: boolean;
  onExplain?: (index: number) => void;
  explainDisabled?: boolean;
  /** The part's key phrases; tapping one opens its bubble (meaning, level, "explain this sentence"). */
  glossary?: RadioGlossaryItem[];
}) {
  const t = useTranslations('radio.player');
  const tRadio = useTranslations('radio');
  const listRef = useRef<HTMLOListElement | null>(null);
  const userScrolledAt = useRef(0);
  const [menuAt, setMenuAt] = useState<number | null>(null);
  const [bubble, setBubble] = useState<{ index: number; term: RadioGlossaryItem } | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelPress = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };
  useEffect(() => cancelPress, []);
  useEffect(() => {
    setMenuAt(null);
    setBubble(null);
  }, [sentences]);

  useEffect(() => {
    if (Date.now() - userScrolledAt.current < 5000) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [activeIndex]);

  return (
    <ol
      ref={listRef}
      aria-label={t('captions')}
      aria-live="polite"
      onWheel={() => (userScrolledAt.current = Date.now())}
      onTouchMove={() => (userScrolledAt.current = Date.now())}
      data-testid="radio-captions"
      className="flex flex-col gap-2"
    >
      {sentences.map((s, i) => (
        <li
          key={`${s.seq}-${i}`}
          data-index={i}
          data-testid="radio-sentence"
          aria-current={i === activeIndex && playing ? 'true' : undefined}
          onPointerDown={
            onExplain
              ? (e) => {
                  if (e.pointerType === 'mouse' && e.button !== 0) return;
                  cancelPress();
                  pressTimer.current = setTimeout(() => setMenuAt(i), LONG_PRESS_MS);
                }
              : undefined
          }
          onPointerUp={onExplain ? cancelPress : undefined}
          onPointerLeave={onExplain ? cancelPress : undefined}
          onPointerCancel={onExplain ? cancelPress : undefined}
          onContextMenu={
            onExplain
              ? (e) => {
                  e.preventDefault();
                  cancelPress();
                  setMenuAt(i);
                }
              : undefined
          }
          className={cn(
            'select-none rounded-lg px-3 py-2 text-base leading-relaxed transition-colors [-webkit-touch-callout:none]',
            i === activeIndex ? 'bg-radio-surface-raised text-radio-text' : i < activeIndex ? 'text-radio-secondary' : 'text-radio-muted',
            // KAZI-1455: the host's commentary and the recap are set apart from the story text.
            s.tone ? 'border-l-2 border-radio-ring pl-3 text-sm' : null
          )}
          data-tone={s.tone}
        >
          {s.tone ? (
            <span className="mb-0.5 block text-xs font-medium text-radio-muted">
              {tRadio(s.tone === 'recap' ? 'serial.recapLabel' : 'serial.commentaryLabel')}
            </span>
          ) : null}
          {s.speaker ? (
            <span className="mb-0.5 block text-xs font-medium text-radio-muted" data-testid="radio-sentence-speaker">
              {s.speaker}
            </span>
          ) : null}
          {glossary?.length
            ? splitPhrases(s.text, glossary).map((piece, k) =>
                piece.term ? (
                  <button
                    key={k}
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuAt(null);
                      setBubble(bubble?.index === i && bubble.term.term === piece.term!.term ? null : { index: i, term: piece.term! });
                    }}
                    data-testid="radio-phrase"
                    className="underline decoration-primary/60 decoration-2 underline-offset-4 hover:decoration-primary"
                  >
                    {piece.text}
                  </button>
                ) : (
                  <span key={k}>{piece.text}</span>
                )
              )
            : s.text}
          {s.pending && !s.audioUrl ? <span className="ml-1 text-radio-muted">…</span> : null}
          {bubble?.index === i ? (
            <div role="dialog" aria-label={bubble.term.term} className="mt-2 rounded-lg border border-radio-surface-raised bg-radio-surface p-3 text-sm shadow-sm" data-testid="radio-phrase-bubble">
              <p className="font-medium text-radio-text">
                {bubble.term.term}
                {bubble.term.cefr ? <span className="ml-2 rounded bg-radio-surface-raised px-1.5 py-0.5 text-xs text-radio-secondary">{bubble.term.cefr}</span> : null}
              </p>
              {bubble.term.gloss ? <p className="mt-1 text-radio-secondary">{bubble.term.gloss}</p> : null}
              <div className="mt-2 flex gap-2">
                {onExplain ? (
                  <button
                    type="button"
                    disabled={explainDisabled}
                    onClick={() => {
                      setBubble(null);
                      onExplain(i);
                    }}
                    data-testid="radio-phrase-explain"
                    className="rounded-lg border border-radio-surface-raised px-3 py-1.5 text-sm disabled:opacity-50"
                  >
                    {t('explain')}
                  </button>
                ) : null}
                <button type="button" onClick={() => setBubble(null)} className="rounded-lg px-2 py-1.5 text-sm text-radio-muted">
                  {tRadio('notice.close')}
                </button>
              </div>
            </div>
          ) : null}
          {onExplain && menuAt === i ? (
            <div role="menu" className="mt-2 flex gap-2" data-testid="radio-sentence-menu">
              <button
                type="button"
                role="menuitem"
                autoFocus
                disabled={explainDisabled}
                onClick={() => {
                  setMenuAt(null);
                  onExplain(i);
                }}
                data-testid="radio-explain"
                className="rounded-lg border border-radio-surface-raised bg-radio-surface px-3 py-1.5 text-sm text-radio-text shadow-sm disabled:opacity-50"
              >
                {t('explain')}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => setMenuAt(null)}
                className="rounded-lg px-2 py-1.5 text-sm text-radio-muted"
              >
                {tRadio('cancel')}
              </button>
            </div>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/** `0.8` → `0.8×`, `0.75` → `0.75×`, `1` → `1×`. */
export function speedLabel(v: number): string {
  return `${Number(v.toFixed(2))}×`;
}

/**
 * The speed slider (0.5× … 1.2×, pitch kept). `onChange` follows the thumb; `onCommit` is called once when the
 * listener lets go (pointer up, key up, or leaving the slider) with where it was before and where it is now.
 * `level` is the position for the listener's level: a mark on the track that does not move, so the listener sees
 * whether they are faster or slower than it. No mark when the level is not known.
 */
export function SpeedSlider({
  value,
  level,
  disabled,
  hint,
  label,
  onChange,
  onCommit,
}: {
  value: PlayerSpeed;
  level?: PlayerSpeed | null;
  disabled?: boolean;
  hint?: string | null;
  label: string;
  onChange: (s: PlayerSpeed) => void;
  onCommit?: (from: PlayerSpeed, to: PlayerSpeed) => void;
}) {
  const from = useRef<PlayerSpeed | null>(null);
  const latest = useRef(value);
  latest.current = value;
  const commit = () => {
    const start = from.current;
    from.current = null;
    if (start != null && start !== latest.current) onCommit?.(start, latest.current);
  };
  const t = useTranslations('radio.player');
  // Where the mark sits: the same fraction of the track as the thumb's centre at that value (the thumb is about
  // 16px wide, so its centre runs from 8px inside one end to 8px inside the other).
  const at = level != null ? (clampSpeed(level) - SPEED_MIN) / (SPEED_MAX - SPEED_MIN) : null;
  const side = level == null || value === level ? 'at' : value > level ? 'above' : 'below';
  return (
    <label className="flex w-full max-w-xs flex-col items-center gap-1 text-sm text-radio-secondary">
      <span data-testid="radio-speed-label">{label}</span>
      <span className="relative block w-full pb-5">
      <input
        type="range"
        className="w-full accent-primary disabled:opacity-50"
        min={SPEED_MIN}
        max={SPEED_MAX}
        step={SPEED_STEP}
        value={value}
        disabled={disabled}
        aria-valuetext={speedLabel(value)}
        data-testid="radio-speed"
        onChange={(e) => {
          if (from.current == null) from.current = latest.current;
          const next = clampSpeed(Number(e.target.value));
          latest.current = next;
          onChange(next);
        }}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      {at != null && level != null ? (
        <span
          className="pointer-events-none absolute top-0 flex -translate-x-1/2 flex-col items-center"
          style={{ left: `calc(${at * 100}% + ${8 - at * 16}px)` }}
          data-testid="radio-speed-level"
          data-level={level}
          data-side={side}
        >
          <span className="h-5 w-0.5 rounded bg-radio-muted" aria-hidden />
          <span className="mt-0.5 whitespace-nowrap text-xs text-radio-secondary">{t('speedLevel', { rate: speedLabel(level) })}</span>
        </span>
      ) : null}
      </span>
      {hint ? (
        <span className="text-xs text-radio-secondary" data-testid="radio-speed-hint">
          {hint}
        </span>
      ) : null}
    </label>
  );
}

/**
 * Controls: play / pause, repeat the current sentence, and the speed slider. The slider can be moved before
 * playback starts and while it is paused; while a sentence plays it is locked and says so.
 */
export function PlayerControls({
  playing,
  disabled,
  speed,
  speedLevel,
  onPlay,
  onPause,
  onRepeat,
  onSpeed,
  onSpeedCommit,
}: {
  playing: boolean;
  disabled?: boolean;
  speed: PlayerSpeed;
  /** The position for the listener's level: marked on the slider. */
  speedLevel?: PlayerSpeed | null;
  onPlay: () => void;
  onPause: () => void;
  onRepeat: () => void;
  onSpeed: (s: PlayerSpeed) => void;
  onSpeedCommit?: (from: PlayerSpeed, to: PlayerSpeed) => void;
}) {
  const t = useTranslations('radio.player');
  const btn =
    'inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-radio-surface-raised bg-radio-surface px-3 text-sm hover:bg-radio-surface-raised disabled:opacity-50';
  return (
    <div className="flex flex-col items-center gap-3" data-testid="radio-controls">
      <div className="flex items-center justify-center gap-3">
        <button type="button" className={btn} onClick={onRepeat} disabled={disabled} aria-label={t('repeat')}>
          <RotateCcw className="h-5 w-5" aria-hidden />
        </button>
        <button
          type="button"
          className={cn(btn, 'h-14 w-14 bg-radio-surface-raised text-radio-text')}
          onClick={playing ? onPause : onPlay}
          disabled={disabled}
          aria-label={playing ? t('pause') : t('play')}
          data-testid="radio-play-pause"
        >
          {playing ? <Pause className="h-6 w-6" aria-hidden /> : <Play className="h-6 w-6" aria-hidden />}
        </button>
      </div>
      <SpeedSlider
        value={speed}
        level={speedLevel}
        disabled={disabled || playing}
        hint={playing ? t('speedLocked') : null}
        label={t('speed', { rate: speedLabel(speed) })}
        onChange={onSpeed}
        onCommit={onSpeedCommit}
      />
    </div>
  );
}

/** KAZI-1513: the cover image and its "AI" badge (Personal radio 0.36, Look · Covers and AI label · Covers). */
type ShellCover = { src?: string | null; aiBadge?: boolean; aiBadgeLabel?: string };

export function PlayerShell({
  back,
  title,
  action,
  children,
  footer,
  aigcLabel,
  nowPlaying,
  cover,
  subhead,
}: {
  back: React.ReactNode;
  title: string;
  /**
   * KAZI-1242 (D20 = E1): where the region must label, the permanent line "本音频由人工智能生成" under the
   * header. Always there while the page is: no close button, not only once, not tucked in a menu.
   */
  aigcLabel?: string | null;
  /** A control on the title row: the radio home's settings gear, the player's "more" menu. */
  action?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /**
   * KAZI-1512 (Personal radio 0.35, Player · Now playing): the cover and how far in, beside the title. Leave it
   * out on screens that are not playing (settings, replay, a serial story's page).
   */
  nowPlaying?: ({ kind: RadioCoverKind; detail?: string | null } & ShellCover) | null;
  /** KAZI-1513: a cover beside the title on a screen that is not playing (a serial story's page). */
  cover?: ({ kind: RadioCoverKind } & ShellCover) | null;
  /** A row that stays under the header and above the AI label, outside the scrolling part (a case's level switch). */
  subhead?: React.ReactNode;
}) {
  const head = nowPlaying ?? cover ?? null;
  return (
    <div className={cn('flex h-full flex-col', RADIO_PAGE)} data-testid="radio-player">
      <div className="mx-auto w-full max-w-content px-4 pt-2">{back}</div>
      <div className="mx-auto flex w-full max-w-content items-center justify-between gap-3 px-4 pb-2">
        <div className="flex min-w-0 items-center gap-3" data-testid={nowPlaying ? 'radio-now-playing' : undefined}>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-radio-text" data-testid="radio-title">
              {title}
            </h1>
            {nowPlaying?.detail ? (
              <p className="text-xs text-radio-muted" data-testid="radio-now-playing-detail">
                {nowPlaying.detail}
              </p>
            ) : null}
          </div>
          {/* After the title in the markup (its badge text is read after the title), first on screen. */}
          {head ? (
            <RadioCover
              kind={head.kind}
              size={64}
              src={head.src}
              aiBadge={head.aiBadge}
              aiBadgeLabel={head.aiBadgeLabel}
              className="order-first"
            />
          ) : null}
        </div>
        {action}
      </div>
      {subhead ? <div className="mx-auto w-full max-w-content px-4 pb-2">{subhead}</div> : null}
      {aigcLabel ? (
        <p className="mx-auto w-full max-w-content px-4 pb-2 text-xs text-radio-muted" data-testid="radio-aigc-label">
          {aigcLabel}
        </p>
      ) : null}
      <div className="mx-auto w-full max-w-content flex-1 overflow-y-auto px-4 pb-4">{children}</div>
      {/* The microphone's reserved space (Look · Space for the microphone): above the bottom safe area, never in it. */}
      {footer ? (
        <div className="mx-auto w-full max-w-content px-4 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] pt-3" data-testid="radio-player-footer">
          {footer}
        </div>
      ) : null}
    </div>
  );
}
