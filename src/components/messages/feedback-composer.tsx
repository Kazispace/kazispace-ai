'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';

import { FaqRows } from '@/components/messages/feedback-faq-rows';
import { FEEDBACK_CATEGORIES, feedbackCategoryName } from '@/components/messages/feedback-kind';
import { ScreenshotStrip } from '@/components/messages/screenshot-strip';
import { Button } from '@/components/ui/button';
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
import { screenshotIds, screenshotsUploading } from '@/lib/messages/screenshots';
import { useMessagesStore } from '@/lib/messages/store';
import { cn } from '@/lib/utils';
import { LIST_GROUP, SECTION_TITLE } from '@/components/messages/list-group';

/** The counter is announced once this few characters are left. */
const COUNTER_NEAR = 100;
/** Up to three questions of the chosen kind. */
const RELATED_MAX = 3;

type Refusal = 'tooManyOpen' | 'dailyLimit' | 'attachment' | 'other';

/**
 * The category + text + screenshots + Send fields of a feedback submission (KAZI-1603; messages.md,
 * Writing feedback). Shared by the Feedback tab (inline, no navigation needed) and the full-page form
 * reached from an FAQ answer or a closed thread (which also has its own back link and leave-confirm).
 */
export function FeedbackComposer({
  locale,
  category,
  onSent,
}: {
  locale: string;
  category: string | null;
  onSent: (id: number) => void;
}) {
  const t = useTranslations('messages');
  const tStates = useTranslations('states');
  const form = useFeedbackStore((s) => s.form);
  const faq = useFeedbackStore((s) => s.faq);
  const { setForm, shots, formSent, loadMine } = useFeedbackStore.getState();
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);

  // Opened with a category already chosen (an FAQ answer, or a closed thread's "start new").
  useEffect(() => {
    if (category && FEEDBACK_CATEGORIES.includes(category)) setForm({ category });
  }, [category, setForm]);

  const related = faqOfCategory(faq.items, form.category, RELATED_MAX);
  const left = FEEDBACK_TEXT_MAX - form.text.length;
  const canSend = !sending && form.category != null && form.text.trim().length > 0 && !screenshotsUploading(form.shots);

  const send = async () => {
    if (!canSend || form.category == null) return;
    setSending(true);
    setRefusal(null);
    const res = await createFeedback({ category: form.category, text: form.text.trim(), attachments: screenshotIds(form.shots) });
    if (res.success && res.data) {
      formSent();
      void loadMine();
      void useMessagesStore.getState().refreshSummary();
      onSent(res.data.id);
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
    <form
      className="space-y-6"
      data-testid="feedback-composer"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <fieldset disabled={sending}>
        <legend className="mb-2 text-sm font-semibold text-workspace-text">{t('feedback.form.category')}</legend>
        <div className={LIST_GROUP}>
          {FEEDBACK_CATEGORIES.map((value) => (
            <label key={value} className="flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2 text-base text-workspace-text">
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
          <h2 id="feedback-related" className={cn('mb-1', SECTION_TITLE)}>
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
  );
}
