'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import {
  COMMUNITY_CODE_AGE_REQUIRED,
  COMMUNITY_CODE_MINOR_KIND,
  COMMUNITY_CODE_MUTED,
  COMMUNITY_CODE_NAME_REQUIRED,
  COMMUNITY_CODE_NOT_MEMBER,
  COMMUNITY_CODE_RATE,
  FEEDBACK_CODE_ATTACHMENT,
  FEEDBACK_SCREENSHOT_MAX_MB,
} from '@/lib/messages/api';
import { formatFullTime } from '@/lib/messages/format';
import { markNavIntent } from '@/lib/perf/nav-intent';
import { topLevelHref } from '@/lib/top-level-nav';
import type { ApiResponse } from '@/types';
import type { CommunityGroup, CommunityProfile } from '@/types/messages';

/** Why the server refused a post or a comment (messages.md, Refusals when writing a post or a comment). */
export type WriteRefusal =
  | { kind: 'name' | 'age' | 'rate' | 'notMember' | 'minorKind' | 'picture' | 'audio' | 'other' }
  | { kind: 'muted'; until: string | null };

export function writeRefusalOf(res: ApiResponse<unknown>, opts: { audio?: boolean } = {}): WriteRefusal {
  switch (res.errorCode) {
    case COMMUNITY_CODE_NAME_REQUIRED:
      return { kind: 'name' };
    case COMMUNITY_CODE_AGE_REQUIRED:
      return { kind: 'age' };
    case COMMUNITY_CODE_MUTED: {
      const until = res.errorDetail?.muted_until;
      return { kind: 'muted', until: typeof until === 'string' ? until : null };
    }
    case COMMUNITY_CODE_RATE:
      return { kind: 'rate' };
    case COMMUNITY_CODE_NOT_MEMBER:
      return { kind: 'notMember' };
    case COMMUNITY_CODE_MINOR_KIND:
      return { kind: 'minorKind' };
    case FEEDBACK_CODE_ATTACHMENT:
      return { kind: opts.audio ? 'audio' : 'picture' };
    default:
      return { kind: 'other' };
  }
}

/** "Add your birth year and month to post or comment", with the one action that opens Me. */
export function AgeRequired({ locale }: { locale: string }) {
  const t = useTranslations('messages');
  const tScenes = useTranslations('scenes');
  return (
    <div data-testid="community-age-required">
      <p className="text-sm text-workspace-secondary">{t('community.error.ageRequired')}</p>
      <Link
        href={topLevelHref(locale, 'me')}
        onClick={() => markNavIntent()}
        className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
        data-testid="community-open-me"
      >
        {tScenes('openMe')}
      </Link>
    </div>
  );
}

export function MutedLine({ locale, until }: { locale: string; until: string | null }) {
  const t = useTranslations('messages');
  return (
    <p className="text-sm text-workspace-secondary" data-testid="community-muted">
      {t('community.error.muted', { time: until ? formatFullTime(until, locale) : '' })}
    </p>
  );
}

/** "Join this group to post, comment or like", with Join (or Ask to join) acting in place. */
export function JoinToTakePart({
  group,
  busy,
  removed,
  onJoin,
}: {
  group: CommunityGroup | null;
  busy: boolean;
  removed: boolean;
  onJoin: () => void;
}) {
  const t = useTranslations('messages');
  if (removed) {
    return (
      <p role="alert" className="text-sm text-feedback-error" data-testid="group-removed">
        {t('community.group.removed')}
      </p>
    );
  }
  return (
    <div data-testid="community-join-to-take-part" className="flex flex-wrap items-center gap-3">
      <p className="min-w-0 flex-1 text-sm text-workspace-secondary">
        {group?.membership === 'pending' ? t('community.group.waiting') : t('community.group.joinToTakePart')}
      </p>
      {group && group.membership == null ? (
        <Button type="button" onClick={onJoin} disabled={busy} className="min-h-11" data-testid="community-join">
          {group.join_mode === 'open' ? t('community.group.join') : t('community.group.ask')}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * What stands in place of the write actions when the user may not write, as far as the app can tell before
 * they try: a muted user sees until when; a user with no birth year and month is sent to Me. Answers null
 * when nothing stands in the way. The app shows what the profile says and works nothing out from an age.
 */
export function writeBlock(profile: CommunityProfile | null): 'muted' | 'age' | null {
  if (!profile) return null;
  if (profile.muted_until) return 'muted';
  if (profile.post_kinds.length === 0) return 'age';
  return null;
}

/** A refusal's line above the send button. What the user wrote is kept by the caller. */
export function WriteRefusalLine({ locale, refusal }: { locale: string; refusal: WriteRefusal | null }) {
  const t = useTranslations('messages');
  const tStates = useTranslations('states');
  if (!refusal || refusal.kind === 'name' || refusal.kind === 'minorKind') return null;
  return (
    <div role="alert" data-testid="community-refusal" data-refusal={refusal.kind} className="mb-2 text-sm text-feedback-error">
      {refusal.kind === 'age' ? (
        <AgeRequired locale={locale} />
      ) : refusal.kind === 'muted' ? (
        t('community.error.muted', { time: refusal.until ? formatFullTime(refusal.until, locale) : '' })
      ) : refusal.kind === 'rate' ? (
        t('community.error.rate')
      ) : refusal.kind === 'notMember' ? (
        t('community.group.joinToTakePart')
      ) : refusal.kind === 'picture' ? (
        t('feedback.error.attachment', { size: FEEDBACK_SCREENSHOT_MAX_MB })
      ) : refusal.kind === 'audio' ? (
        t('community.error.audio')
      ) : (
        tStates('retry')
      )}
    </div>
  );
}
