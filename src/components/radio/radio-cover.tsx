'use client';

import { BookOpen, Library, Radio } from 'lucide-react';
import { useState } from 'react';

import { cn } from '@/lib/utils';

/** What a cover stands for (kazispace-ui Personal radio 0.36, Look · Covers). */
export type RadioCoverKind = 'story' | 'serial' | 'program';

/**
 * The fallback by kind: a gradient with the kind's icon, used when there is no `cover_url` **or the image fails
 * to load** (the link is signed for 15 minutes, so a page left open can outlive it; never a broken image).
 * Stories `accent-start` → `bg-top`, serial stories `now` → `bg-top`, programmes `accent-end` → `bg-bottom`.
 */
const FALLBACK: Record<RadioCoverKind, string> = {
  story: 'from-radio-accent-start to-radio-bg-top',
  serial: 'from-radio-now to-radio-bg-top',
  program: 'from-radio-accent-end to-radio-bg-bottom',
};

const ICON = { story: BookOpen, serial: Library, program: Radio } as const;

/** Personal radio 0.36 (AI label · Covers): 16px on covers of 64px or more, 12px below. */
const BADGE_MIN_COVER = 64;

/**
 * A square cover (KAZI-1513). The picture itself is decoration, hidden from assistive technology: the title beside
 * it names the item. An image cover in a region that labels AI content (`aiBadge`) carries the "AI" badge, drawn
 * here over the image, never part of it; the gradient fallback has none. For screen readers the badge's text
 * (`aiBadgeLabel`, `radio.player.aigcCover`) is read with the card: place the cover **after** the title in the
 * markup and pull it to the front with `order-first`, so it is read after the title ("The lost key. This image is
 * AI-generated."), once per card, and is not a focus stop.
 */
export function RadioCover({
  kind,
  size = 56,
  src,
  aiBadge = false,
  aiBadgeLabel,
  className,
}: {
  kind: RadioCoverKind;
  size?: number;
  /** `cover_url` from the contract; `null` / absent ⇒ the fallback. */
  src?: string | null;
  /** `availability.aigc_label` is true (or `GET home` failed: the same safe side as the audio label). */
  aiBadge?: boolean;
  aiBadgeLabel?: string;
  className?: string;
}) {
  // The link that failed, so a new one (a refreshed home) is tried again.
  const [failed, setFailed] = useState<string | null>(null);
  const image = src && failed !== src ? src : null;
  const badge = Boolean(image && aiBadge);
  const Icon = ICON[kind];
  const big = size >= BADGE_MIN_COVER;
  return (
    <span className={cn('relative inline-flex shrink-0', className)} style={{ width: size, height: size }}>
      <span
        aria-hidden
        data-testid="radio-cover"
        data-kind={kind}
        data-image={image ? 'true' : 'false'}
        style={{ width: size, height: size }}
        className={cn(
          'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl',
          image ? 'bg-radio-surface-raised' : cn('bg-gradient-to-br', FALLBACK[kind]),
        )}
      >
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- a signed link per request, not an optimisable asset
          <img
            src={image}
            alt=""
            width={size}
            height={size}
            loading="lazy"
            decoding="async"
            onError={() => setFailed(image)}
            className="h-full w-full object-cover"
          />
        ) : (
          <Icon className="text-white/85" style={{ width: size * 0.42, height: size * 0.42 }} />
        )}
        {badge ? (
          <span
            data-testid="radio-cover-ai"
            className={cn(
              'absolute inline-flex items-center rounded bg-radio-bg-bottom/80 font-bold leading-none text-radio-on-accent',
              big ? 'bottom-1 right-1 h-4 px-1 text-[10px]' : 'bottom-0.5 right-0.5 h-3 px-0.5 text-[8px]',
            )}
          >
            AI
          </span>
        ) : null}
      </span>
      {badge && aiBadgeLabel ? (
        <span className="sr-only" data-testid="radio-cover-ai-label">
          {aiBadgeLabel}
        </span>
      ) : null}
    </span>
  );
}
