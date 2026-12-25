'use client';

/**
 * KAZI-1779 (kazispace-ui Exam 0.26 "Starting point", D81): before the first practice, ask once how the user's
 * English is now. The answer sets where the first questions and the level estimate start, so a beginner does not see
 * a level that is too high and then falls. The card sits above Chat and Level Sprint and never blocks them.
 *
 * Shown only while the server says `start_level.ask`; an older server, or the switch off, sends nothing ⇒ no card.
 * Once the answer is no, that is remembered per user in this browser, so later visits do not read the ability again
 * (`ask` never goes back to true: practice is not undone).
 */
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { useEnglishAbility } from '@/hooks/use-english-ability';
import { setUserInfo } from '@/lib/auth';
import { savePreferences } from '@/lib/save-preferences';
import { useAuthStore } from '@/lib/store';
import type { EnglishStartLevel } from '@/types/english-ability';
import type { User } from '@/types';

const OPTIONS = ['beginner', 'basic', 'fluent'] as const;

export const startLevelDoneKey = (userId: string) => `kazi-start-level-done:${userId}`;

function readDone(userId: string): boolean {
  try {
    return window.localStorage.getItem(startLevelDoneKey(userId)) === '1';
  } catch {
    return false;
  }
}

function rememberDone(userId: string): void {
  try {
    window.localStorage.setItem(startLevelDoneKey(userId), '1');
  } catch {
    // Storage blocked: the server's answer still decides on the next visit.
  }
}

/** `shown` is false in Passport mode: the card stays mounted, so a Skip there and back is not forgotten. */
export function StartLevelCard({ shown }: { shown: boolean }) {
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const user = useAuthStore((s) => s.user);
  if (!isLoggedIn || !user?.id) return null;
  return <SignedInCard key={user.id} user={user} shown={shown} />;
}

function SignedInCard({ user, shown }: { user: User; shown: boolean }) {
  const t = useTranslations('exam.startLevel');
  const updateUser = useAuthStore((s) => s.updateUser);
  const queryClient = useQueryClient();
  const [done, setDone] = useState(() => readDone(user.id));
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const { state } = useEnglishAbility({ enabled: !done, refreshKey: null });
  const ask = state.kind === 'ready' ? state.ability.start_level?.ask : undefined;

  useEffect(() => {
    if (ask === false) rememberDone(user.id);
  }, [ask, user.id]);

  if (done || ask !== true || !shown) return null;

  const choose = async (value: EnglishStartLevel) => {
    if (saving) return;
    setSaving(true);
    setFailed(false);
    const res = await savePreferences({ english: { start_level: value } }, user.preferencesUpdatedAt);
    setSaving(false);
    if (res.success && res.data) {
      updateUser(res.data);
      setUserInfo({ ...user, ...res.data });
      rememberDone(user.id);
      setDone(true);
      void queryClient.invalidateQueries({ queryKey: ['english-ability'] });
    } else if (value === 'skip') {
      setDone(true); // This visit only: nothing was saved, so the next visit may ask again.
    } else {
      setFailed(true);
    }
  };

  return (
    <section
      data-testid="start-level-card"
      aria-labelledby="start-level-title"
      aria-busy={saving}
      className="shrink-0 border-b border-workspace-border bg-white px-4 py-3"
    >
      <div className="mx-auto w-full max-w-content">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="start-level-title" className="text-base font-semibold leading-tight text-workspace-text">
              {t('title')}
            </h2>
            <p className="mt-1 text-xs text-workspace-secondary">{t('hint')}</p>
          </div>
          <button
            type="button"
            disabled={saving}
            data-testid="start-level-skip"
            onClick={() => void choose('skip')}
            className="-my-2 -mr-2 min-h-[44px] shrink-0 rounded-lg px-3 text-sm text-workspace-secondary hover:bg-workspace-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60"
          >
            {t('skip')}
          </button>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {OPTIONS.map((value) => (
            <button
              key={value}
              type="button"
              disabled={saving}
              data-testid={`start-level-${value}`}
              onClick={() => void choose(value)}
              className="min-h-[44px] rounded-lg border border-workspace-border px-3 py-2 text-left hover:border-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60"
            >
              <span className="block text-sm font-semibold text-workspace-text">{t(value)}</span>
              <span className="mt-0.5 block text-xs text-workspace-secondary">{t(`${value}Hint`)}</span>
            </button>
          ))}
        </div>
        {failed ? (
          <p role="alert" data-testid="start-level-failed" className="mt-2 text-sm text-red-600">
            {t('failed')}
          </p>
        ) : null}
      </div>
    </section>
  );
}
