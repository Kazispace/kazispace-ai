'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { ChevronRight, Loader2 } from 'lucide-react';

import { BackLink } from '@/components/navigation/back-link';
import { ResultBadge, badgeKey } from '@/components/scenes/result-badge';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Card, CardContent } from '@/components/ui/card';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { deleteScenarioRecords, getScenarioRecords } from '@/lib/scenario/api';
import { isScenarioLocale, sceneReviewHref, scenesHref } from '@/lib/scenario/routes';
import { useUIStore } from '@/lib/store';
import type { ScenarioRecord } from '@/types/scenario';
import { RADIO_PAGE } from '@/lib/radio/theme';
import { cn } from '@/lib/utils';

type Load = 'loading' | 'ready' | 'error';

/**
 * The practice records (KAZI-1502; kazispace-ui scenario-english.md 0.1, Practice records): one row per
 * finished scene, newest first, with no words of the user's in it. A row whose review is still kept opens it;
 * the app reads `review_available` and never works the date out itself.
 */
export function SceneRecords({ locale }: { locale: string }) {
  const t = useTranslations('scenes');
  const tNav = useTranslations('nav');
  const tStates = useTranslations('states');
  const showToast = useUIStore((s) => s.showToast);
  const { ready, authenticated } = useAuthReady();
  const enabled = isScenarioLocale(locale) && ready && authenticated;
  const [load, setLoad] = useState<Load>('loading');
  const [records, setRecords] = useState<ScenarioRecord[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [more, setMore] = useState(false);

  const fetchPage = useCallback(async (before: string | null) => {
    const res = await getScenarioRecords(before);
    if (!res.success || !res.data) return false;
    const page = res.data;
    setRecords((cur) => (before ? [...cur, ...page.records] : page.records));
    setNext(page.next_before ?? null);
    return true;
  }, []);

  const first = useCallback(async () => {
    setLoad('loading');
    setLoad((await fetchPage(null)) ? 'ready' : 'error');
  }, [fetchPage]);
  useEffect(() => {
    if (enabled) void first();
  }, [enabled, first]);

  const older = async () => {
    if (!next || more) return;
    setMore(true);
    // The button stays for another try; a failure is said, not swallowed.
    if (!(await fetchPage(next))) showToast(t('unavailable'), 'error');
    setMore(false);
  };

  const date = (at: string) => {
    const d = new Date(at);
    // The user's own time zone and the app's language.
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });
  };
  const button = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-radio-muted text-radio-text px-4 text-sm hover:bg-radio-surface-raised';

  return (
    <div className={cn('flex h-full flex-col', RADIO_PAGE)} data-testid="scene-records" data-state={load}>
      <header className="bg-radio-bar">
        <div className="mx-auto w-full max-w-content px-4">
          <BackLink href={scenesHref(locale)} label={tNav('scenes')} tone="scenes" />
        </div>
      </header>
      <div className="mx-auto w-full max-w-content flex-1 space-y-4 overflow-y-auto px-4 pb-6 pt-2">
        <h1 className="text-xl font-semibold text-radio-text">{t('records.open')}</h1>
        {!enabled ? null : load === 'loading' ? (
          <div aria-busy="true" data-testid="scene-records-loading" className="space-y-3">
            <div className="h-16 animate-pulse rounded-xl bg-radio-surface" />
            <div className="h-16 animate-pulse rounded-xl bg-radio-surface" />
          </div>
        ) : load === 'error' ? (
          <div className="flex items-center gap-3 text-sm text-radio-secondary" data-testid="scene-records-error">
            <span>{t('unavailable')}</span>
            <button type="button" onClick={() => void first()} className={button}>
              {tStates('retry')}
            </button>
          </div>
        ) : records.length === 0 ? (
          <p className="text-sm text-radio-secondary" data-testid="scene-records-empty">
            {t('records.empty')}
          </p>
        ) : (
          <>
            <ul className="space-y-3">
              {records.map((r) => (
                <li key={r.session_id}>
                  <RecordRow locale={locale} record={r} date={date(r.at)} />
                </li>
              ))}
            </ul>
            {next ? (
              <button type="button" onClick={() => void older()} disabled={more} data-testid="scene-records-more" className="inline-flex min-h-11 items-center text-sm font-medium text-radio-text underline disabled:opacity-60">
                {more ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
                {t('records.more')}
              </button>
            ) : null}
            <ClearSceneRecords onCleared={() => { setRecords([]); setNext(null); }} variant="link" />
          </>
        )}
      </div>
    </div>
  );
}

function RecordRow({ locale, record, date }: { locale: string; record: ScenarioRecord; date: string }) {
  const t = useTranslations('scenes');
  const goals = record.goals_met != null && record.goals_total != null ? { met: record.goals_met, total: record.goals_total } : null;
  // Scenario English 0.6, Practice records: the date, then the result badge (as on the scene list) and the count.
  const body = (
    <span className="min-w-0 flex-1">
      <span className="block text-base font-semibold text-radio-text">{record.title_zh ?? t('records.removed')}</span>
      <span className="mt-1 block text-xs text-radio-muted">{date}</span>
      {record.result || goals ? (
        <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs" data-testid="scene-record-last">
          {record.result ? (
            <ResultBadge result={record.result} grade={record.grade} label={t(badgeKey(record.result, record.grade))} testId="scene-record-result" />
          ) : null}
          {goals ? <span className="text-radio-muted">{t('goalsMet', goals)}</span> : null}
        </span>
      ) : null}
    </span>
  );
  const frame = 'flex items-center gap-3 rounded-xl bg-radio-surface p-4';
  if (!record.review_available) {
    // Not a tap target: the review is no longer kept; the row stays. No chevron, no hover ring.
    return (
      <div className={frame} data-testid="scene-record" data-review="gone">
        <span className="min-w-0 flex-1">
          {body}
          <span className="mt-1 block text-xs text-radio-muted">{t('records.expired')}</span>
        </span>
      </div>
    );
  }
  // A card-shaped tap target (Look): filled, a trailing chevron, a ring on hover.
  return (
    <Link
      href={sceneReviewHref(locale, record.session_id, record.title_zh ? record.card_key : null)}
      className={`${frame} hover:ring-1 hover:ring-radio-muted`}
      data-testid="scene-record"
      data-review="kept"
    >
      {body}
      <ChevronRight className="h-4 w-4 shrink-0 text-radio-muted" aria-hidden data-testid="scene-record-chevron" />
    </Link>
  );
}

/**
 * "Clear practice records" (scenario-english.md, Practice records: Clearing): a confirmation, then
 * `DELETE scenario/records`. It deletes every scene, review and record of the account and cannot be undone.
 *
 * Offered at the end of the records, and under Me (`variant="row"`) whenever the user is signed in: the
 * endpoint works while Scenario English is switched off, so anyone can remove what it kept.
 */
export function ClearSceneRecords({ onCleared, variant }: { onCleared?: () => void; variant: 'link' | 'row' }) {
  const t = useTranslations('scenes');
  const showToast = useUIStore((s) => s.showToast);
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState(false);

  const clear = async () => {
    if (clearing) return;
    setClearing(true);
    const res = await deleteScenarioRecords();
    setClearing(false);
    setConfirming(false);
    if (!res.success) {
      showToast(t('unavailable'), 'error');
      return;
    }
    // The scene list's "last time" lines go with it: the list reads `GET scenario/home` afresh each time it
    // opens (`staleTime: 0`), and it is never on screen together with this control.
    onCleared?.();
    // Under Me nothing on the page changes, so say what is true now. On the records screen the list itself empties.
    if (variant === 'row') showToast(t('records.empty'), 'info');
  };

  return (
    <>
      {variant === 'row' ? (
        <button type="button" onClick={() => setConfirming(true)} className="block w-full text-left" data-testid="me-clear-scene-records">
          <Card className="cursor-pointer transition-colors hover:border-red-300">
            <CardContent className="p-4">
              <span className="font-medium text-red-600">{t('records.clear')}</span>
            </CardContent>
          </Card>
        </button>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} data-testid="scene-records-clear" className="inline-flex min-h-11 items-center text-sm font-medium text-radio-text underline">
          {t('records.clear')}
        </button>
      )}
      <ConfirmDialog
        open={confirming}
        title={t('records.clearTitle')}
        description={t('records.clearBody')}
        confirmLabel={t('records.clearYes')}
        cancelLabel={t('records.clearNo')}
        destructive={variant === 'row'}
        tone={variant === 'row' ? 'default' : 'radio'}
        onConfirm={() => void clear()}
        onCancel={() => !clearing && setConfirming(false)}
      />
    </>
  );
}
