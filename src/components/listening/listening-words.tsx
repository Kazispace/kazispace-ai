'use client';

/**
 * A practice's words (KAZI-1737; kazispace-ui easy-listening.md, "Practice page" 5): each with its meaning
 * and an add button. Saved: a check; a tap removes it again. A full word list says so in a toast.
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Plus } from 'lucide-react';

import { FL_CODE_VOCAB_FULL, deleteFunListeningVocab, postFunListeningVocab } from '@/lib/fun-listening/api';
import { useUIStore } from '@/lib/store';
import type { FunListeningVocab } from '@/types/fun-listening';

export function ListeningWords({ itemId, words }: { itemId: string; words: FunListeningVocab[] }) {
  const t = useTranslations('listening.words');
  const showToast = useUIStore((s) => s.showToast);
  // The saved id of each word, by term: null when not saved.
  const [saved, setSaved] = useState<Record<string, number | null>>(() =>
    Object.fromEntries(words.filter((w) => w.term).map((w) => [w.term as string, w.vocab_id ?? null]))
  );
  const [busy, setBusy] = useState<string | null>(null);
  const list = words.filter((w) => w.term);
  if (list.length === 0) return null;

  const toggle = async (term: string) => {
    if (busy) return;
    setBusy(term);
    const id = saved[term];
    if (id == null) {
      const res = await postFunListeningVocab({ item_id: itemId, term });
      if (res.success && res.data?.vocab_id != null) setSaved((s) => ({ ...s, [term]: res.data!.vocab_id }));
      else if (res.errorCode === FL_CODE_VOCAB_FULL) showToast(t('full'), 'error');
    } else {
      const res = await deleteFunListeningVocab(id);
      if (res.success) {
        setSaved((s) => ({ ...s, [term]: null }));
        showToast(t('removed'));
      } else {
        showToast(t('removeFailed'), 'error');
      }
    }
    setBusy(null);
  };

  return (
    <section className="flex flex-col gap-2 py-3" data-testid="listening-words">
      <h2 className="text-base font-semibold text-radio-text">{t('title')}</h2>
      <ul className="flex flex-col gap-2">
        {list.map((w) => {
          const term = w.term as string;
          const on = saved[term] != null;
          return (
            <li key={term} className="flex items-center justify-between gap-3 rounded-xl bg-radio-surface px-4 py-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-radio-text">{term}</p>
                {w.gloss_zh ? <p className="text-xs text-radio-secondary">{w.gloss_zh}</p> : null}
              </div>
              <button
                type="button"
                onClick={() => void toggle(term)}
                disabled={busy === term}
                aria-label={on ? t('remove') : t('add')}
                aria-pressed={on}
                data-testid={`listening-word-${term}`}
                className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-full text-xs text-radio-text"
              >
                {on ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden />
                    <span>{t('added')}</span>
                  </>
                ) : (
                  <Plus className="h-5 w-5" aria-hidden />
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
