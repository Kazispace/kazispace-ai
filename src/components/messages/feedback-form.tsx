'use client';

import { useEffect, useState, type MouseEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft } from 'lucide-react';

import { FeedbackComposer } from '@/components/messages/feedback-composer';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useFeedbackStore } from '@/lib/messages/feedback-store';
import { feedbackThreadHref, messagesHref } from '@/lib/messages/routes';

/**
 * Writing feedback (KAZI-1603; messages.md, Writing feedback): the same fields as the Feedback tab's inline
 * form (FeedbackComposer), reached here instead when a kind is already chosen (an FAQ answer, a closed
 * thread's "start new") and so needs its own screen with a back link.
 *
 * Leaving by the back link with something written asks first; on Discard the screenshots uploaded here are
 * deleted. Nothing is kept as a draft. The screen says nothing about how fast KaziSpace replies.
 */
export function FeedbackForm({ locale, category }: { locale: string; category: string | null }) {
  const t = useTranslations('messages');
  const tNav = useTranslations('nav');
  const router = useRouter();
  const { ready, authenticated } = useAuthReady();
  const form = useFeedbackStore((s) => s.form);
  const faq = useFeedbackStore((s) => s.faq);
  const { loadFaq, discardForm } = useFeedbackStore.getState();
  const [confirmLeave, setConfirmLeave] = useState(false);

  const enabled = ready && authenticated;
  useEffect(() => {
    if (enabled && faq.load === 'idle') void loadFaq();
  }, [enabled, faq.load, loadFaq]);

  const dirty = form.text.trim().length > 0 || form.shots.length > 0;

  const leave = () => {
    discardForm();
    router.push(messagesHref(locale));
  };
  const onBack = (event: MouseEvent) => {
    event.preventDefault();
    if (dirty) setConfirmLeave(true);
    else leave();
  };

  return (
    <div className="flex h-full flex-col bg-workspace-bg" data-testid="feedback-form">
      <header className="shrink-0">
        <div className="mx-auto w-full max-w-content px-4">
          <a
            href={messagesHref(locale)}
            onClick={onBack}
            aria-label={tNav('backTo', { destination: tNav('messages') })}
            data-testid="feedback-form-back"
            className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            {tNav('messages')}
          </a>
        </div>
      </header>
      <div className="mx-auto w-full max-w-content flex-1 space-y-6 overflow-y-auto px-4 pb-6 pt-2">
        <h1 className="text-xl font-semibold text-workspace-text">{t('feedback.form.title')}</h1>
        <FeedbackComposer
          locale={locale}
          category={category}
          // The new conversation takes the form's place: back from it returns to the Feedback tab, not here.
          onSent={(id) => router.replace(feedbackThreadHref(locale, id))}
        />
      </div>
      <ConfirmDialog
        open={confirmLeave}
        title={t('feedback.form.discardTitle')}
        description={t('feedback.form.discardBody')}
        confirmLabel={t('feedback.form.discardYes')}
        cancelLabel={t('feedback.form.discardNo')}
        destructive
        onConfirm={leave}
        onCancel={() => setConfirmLeave(false)}
      />
    </div>
  );
}
