'use client';

import { useEffect, useState, type MouseEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft, Loader2 } from 'lucide-react';

import { FEEDBACK_CATEGORIES, feedbackCategoryName } from '@/components/messages/feedback-kind';
import { FaqRows } from '@/components/messages/feedback-tab';
import { ScreenshotStrip } from '@/components/messages/screenshot-strip';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useAuthReady } from '@/hooks/use-auth-ready';
import {
  FEEDBACK_CODE_ATTACHMENT,
  FEEDBACK_CODE_DAILY_LIMIT,
  FEEDBACK_CODE_TOO_MANY_OPEN,
  FEEDBACK_OPEN_MAX,
  FEEDBACK_SCREENSHOTS_MAX,
  FEEDBACK_SCREENSHOT_MAX_MB,
  FEEDBACK_TEXT_MAX,
  createFeedback,
} from '@/lib/messages/api';
import { faqOfCategory, useFeedbackStore } from '@/lib/messages/feedback-store';
import { feedbackThreadHref, messagesHref } from '@/lib/messages/routes';
import { screenshotIds, screenshotsUploading } from '@/lib/messages/screenshots';
import { useMessagesStore } from '@/lib/messages/store';
import { cn } from '@/lib/utils';

/** The counter is announced once this few characters are left. */
const COUNTER_NEAR = 100;
/** Up to three questions of the chosen kind. */
const RELATED_MAX = 3;

type Refusal = 'tooManyOpen' | 'dailyLimit' | 'attachment' | 'other';

/**
 * Writing feedback (KAZI-1603; messages.md, Writing feedback): a kind, the text, up to four screenshots, Send.
 * What is written lives in the feedback store, so a visit to an answer and back keeps everything.
 *
 * Leaving by the back link with something written asks first; on Discard the screenshots uploaded here are
 * deleted. Nothing is kept as a draft. The screen says nothing about how fast KaziSpace replies.
 */
export function FeedbackForm({ locale, category }: { locale: string; category: string | null }) {
  const t = useTranslations('messages');
  const tNav = useTranslations('nav');
  const tStates = useTranslations('states');
  const router = useRouter();
  const { ready, authenticated } = useAuthReady();
  const form = useFeedbackStore((s) => s.form);
  const faq = useFeedbackStore((s) => s.faq);
  const { setForm, shots, loadFaq, formSent, discardForm, loadMine } = useFeedbackStore.getState();
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);

  // Opened from an answer: that answer's kind is already chosen.
  useEffect(() => {
    if (category && FEEDBACK_CATEGORIES.includes(category)) setForm({ category });
  }, [category, setForm]);
  const enabled = ready && authenticated;
  useEffect(() => {
    if (enabled && faq.load === 'idle') void loadFaq();
  }, [enabled, faq.load, loadFaq]);

  const related = faqOfCategory(faq.items, form.category, RELATED_MAX);
  const left = FEEDBACK_TEXT_MAX - form.text.length;
  const dirty = form.text.trim().length > 0 || form.shots.length > 0;
  const canSend = !sending && form.category != null && form.text.trim().length > 0 && !screenshotsUploading(form.shots);

  const leave = () => {
    discardForm();
    router.push(messagesHref(locale));
  };
  const onBack = (event: MouseEvent) => {
    event.preventDefault();
    if (dirty) setConfirmLeave(true);
    else leave();
  };

  const send = async () => {
    if (!canSend || form.category == null) return;
    setSending(true);
    setRefusal(null);
    const res = await createFeedback({ category: form.category, text: form.text.trim(), attachments: screenshotIds(form.shots) });
    if (res.success && res.data) {
      formSent();
      void loadMine();
      void useMessagesStore.getState().refreshSummary();
      // The new conversation takes the form's place: back from it returns to the Feedback tab, not here.
      router.replace(feedbackThreadHref(locale, res.data.id));
      return;
    }
    setSending(false);
    setRefusal(
      res.errorCode === FEEDBACK_CODE_TOO_MANY_OPEN
        ? 'tooManyOpen'
        : res.errorCode === FEEDBACK_CODE_DAILY_LIMIT
          ? 'dailyLimit'
          : res.errorCode === FEEDBACK_CODE_ATTACHMENT
            ? 'attachment'
            : 'other'
    );
  };

  const attachmentError = t('feedback.error.attachment', { size: FEEDBACK_SCREENSHOT_MAX_MB });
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
      <form
        className="mx-auto w-full max-w-content flex-1 space-y-6 overflow-y-auto px-4 pb-6 pt-2"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <h1 className="text-xl font-semibold text-workspace-text">{t('feedback.form.title')}</h1>

        <fieldset disabled={sending}>
          <legend className="mb-2 text-sm font-semibold text-workspace-text">{t('feedback.form.category')}</legend>
          <div className="divide-y divide-workspace-border">
            {FEEDBACK_CATEGORIES.map((value) => (
              <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 py-2 text-base text-workspace-text">
                <input
                  type="radio"
                  name="feedback-category"
                  value={value}
                  checked={form.category === value}
                  onChange={() => setForm({ category: value })}
                  data-testid={`feedback-category-${value}`}
                  className="h-4 w-4 accent-primary"
                />
                {feedbackCategoryName(t, value)}
              </label>
            ))}
          </div>
        </fieldset>

        {related.length > 0 ? (
          <section aria-labelledby="feedback-related" data-testid="feedback-related">
            <h2 id="feedback-related" className="mb-1 text-sm font-semibold text-workspace-text">
              {t('feedback.form.related')}
            </h2>
            <FaqRows locale={locale} items={related} fromForm />
          </section>
        ) : null}

        <div>
          <label htmlFor="feedback-text" className="mb-2 block text-sm font-semibold text-workspace-text">
            {t('feedback.form.text')}
          </label>
          <textarea
            id="feedback-text"
            value={form.text}
            onChange={(event) => setForm({ text: event.target.value.slice(0, FEEDBACK_TEXT_MAX) })}
            maxLength={FEEDBACK_TEXT_MAX}
            rows={6}
            disabled={sending}
            placeholder={t('feedback.form.textPlaceholder')}
            aria-describedby="feedback-text-counter"
            data-testid="feedback-text"
            className="w-full rounded-lg border border-workspace-border bg-workspace-input p-3 text-base text-workspace-text placeholder:text-workspace-placeholder focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
          <p
            id="feedback-text-counter"
            // Announced when the limit is near, not on every key.
            aria-live={left <= COUNTER_NEAR ? 'polite' : 'off'}
            data-testid="feedback-text-counter"
            className={cn('mt-1 text-right text-xs', left <= 0 ? 'text-feedback-error' : 'text-workspace-secondary')}
          >
            {t('feedback.form.counter', { count: form.text.length, max: FEEDBACK_TEXT_MAX })}
          </p>
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold text-workspace-text">{t('feedback.form.screenshots')}</p>
          <ScreenshotStrip shots={form.shots} list={shots} disabled={sending} onRefused={() => setRefusal('attachment')} />
          <p className="mt-2 text-xs text-workspace-secondary">
            {t('feedback.form.screenshotHint', { max: FEEDBACK_SCREENSHOTS_MAX, size: FEEDBACK_SCREENSHOT_MAX_MB })}
          </p>
        </div>

        <div>
          {refusal ? (
            <p role="alert" data-testid="feedback-form-refusal" data-refusal={refusal} className="mb-3 text-sm text-feedback-error">
              {refusal === 'tooManyOpen'
                ? t('feedback.error.tooManyOpen', { max: FEEDBACK_OPEN_MAX })
                : refusal === 'dailyLimit'
                  ? t('feedback.error.dailyLimit')
                  : refusal === 'attachment'
                    ? attachmentError
                    : tStates('retry')}
            </p>
          ) : null}
          <Button type="submit" disabled={!canSend} data-testid="feedback-send" className="min-h-11 w-full sm:w-auto">
            {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
            {t('feedback.form.send')}
          </Button>
        </div>
      </form>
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
