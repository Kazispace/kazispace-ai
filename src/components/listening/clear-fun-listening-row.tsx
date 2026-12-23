'use client';

/**
 * Me · Settings: "Clear Easy Listening data" (KAZI-1737; kazispace-ui easy-listening.md, "Clearing from Me",
 * after D29's pattern for the radio). For every signed-in user in every app language: when Me opens it asks
 * `GET home` once; on `200` or `403 fl_not_in_audience` / `fl_paid_required` / `fl_age_required` the row
 * shows, since clearing needs only a signed-in user. On `404` or a failure it is not drawn this time.
 *
 * A tap opens a confirmation; while it clears, the dialog cannot be closed. `204` ⇒ closed + `cleared`.
 * `409 fl_attempt_in_progress` ⇒ sent again after 2 seconds, at most 5 times, then `failed`. `404` ⇒ closed
 * and the row goes, no toast. Anything else ⇒ `failed`.
 *
 * Attempt ids kept for a resend live only on an open practice page, so none outlives this page; nothing
 * else on the device needs dropping. Not the China site's `clearListening` row (Buddy Dialogue, D71).
 */
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';

import { Card, CardContent } from '@/components/ui/card';
import {
  FL_CODE_AGE_REQUIRED,
  FL_CODE_ATTEMPT_IN_PROGRESS,
  FL_CODE_NOT_IN_AUDIENCE,
  FL_CODE_PAID_REQUIRED,
  deleteFunListeningHistory,
  getFunListeningHome,
} from '@/lib/fun-listening/api';
import { useUIStore } from '@/lib/store';

export const CLEAR_IN_PROGRESS_RETRIES = 5;
export const CLEAR_IN_PROGRESS_WAIT_MS = 2000;

const SHOWN_403 = new Set([FL_CODE_NOT_IN_AUDIENCE, FL_CODE_PAID_REQUIRED, FL_CODE_AGE_REQUIRED]);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function ClearFunListeningRow({ authenticated }: { authenticated: boolean }) {
  const t = useTranslations('mine.clearFunListening');
  const tCommon = useTranslations('common');
  const showToast = useUIStore((s) => s.showToast);
  const [shown, setShown] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    if (!authenticated) return;
    let live = true;
    void getFunListeningHome().then((res) => {
      if (!live) return;
      setShown(res.success || (res.status === 403 && SHOWN_403.has(res.errorCode ?? '')));
    });
    return () => {
      live = false;
    };
  }, [authenticated]);

  const clear = async () => {
    setClearing(true);
    for (let n = 0; n <= CLEAR_IN_PROGRESS_RETRIES; n += 1) {
      const res = await deleteFunListeningHistory();
      if (res.success) {
        setClearing(false);
        setConfirming(false);
        showToast(t('cleared'));
        return;
      }
      if (res.status === 409 && res.errorCode === FL_CODE_ATTEMPT_IN_PROGRESS && n < CLEAR_IN_PROGRESS_RETRIES) {
        await sleep(CLEAR_IN_PROGRESS_WAIT_MS);
        continue;
      }
      setClearing(false);
      setConfirming(false);
      if (res.status === 404 && !(res.errorCode ?? '').startsWith('fl_')) setShown(false);
      else showToast(t('failed'), 'error');
      return;
    }
  };

  if (!shown) return null;
  return (
    <>
      <button type="button" onClick={() => setConfirming(true)} className="block w-full text-left" data-testid="me-clear-fun-listening">
        <Card className="cursor-pointer transition-colors hover:border-red-300">
          <CardContent className="p-4">
            <span className="font-medium text-red-600">{t('row')}</span>
          </CardContent>
        </Card>
      </button>
      {confirming ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-4 sm:items-center" onClick={() => !clearing && setConfirming(false)}>
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="me-clear-fl-title"
            aria-describedby="me-clear-fl-text"
            data-testid="me-clear-fun-listening-dialog"
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p id="me-clear-fl-title" className="font-medium text-workspace-text">
              {t('title')}
            </p>
            <p id="me-clear-fl-text" className="mt-2 text-sm text-workspace-text">
              {t('body')}
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                disabled={clearing}
                onClick={() => setConfirming(false)}
                className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50"
              >
                {tCommon('cancel')}
              </button>
              <button
                type="button"
                disabled={clearing}
                onClick={() => void clear()}
                data-testid="me-clear-fun-listening-confirm"
                className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-700 disabled:opacity-70"
              >
                {clearing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                {t('confirm')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
