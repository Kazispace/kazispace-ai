'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { FaqRows } from '@/components/messages/feedback-faq-rows';
import { BackLink } from '@/components/navigation/back-link';
import { buttonVariants } from '@/components/ui/button';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useFeedbackStore } from '@/lib/messages/feedback-store';
import { feedbackFormHref, messagesHref } from '@/lib/messages/routes';
import { markNavIntent } from '@/lib/perf/nav-intent';
import { cn } from '@/lib/utils';
import { CircleHelp } from 'lucide-react';
import { EmptyLine } from '@/components/messages/empty-line';

/** The questions are read once per screen that needs them and are not there yet. */
function useFaq() {
  const { ready, authenticated } = useAuthReady();
  const faq = useFeedbackStore((s) => s.faq);
  const loadFaq = useFeedbackStore((s) => s.loadFaq);
  const enabled = ready && authenticated;
  useEffect(() => {
    if (enabled && faq.load === 'idle') void loadFaq();
  }, [enabled, faq.load, loadFaq]);
  return { faq, loadFaq, enabled };
}

function Frame({ back, children, testId }: { back: React.ReactNode; children: React.ReactNode; testId: string }) {
  return (
    <div className="flex h-full flex-col bg-workspace-bg" data-testid={testId}>
      <header className="shrink-0">
        <div className="mx-auto w-full max-w-content px-4">{back}</div>
      </header>
      <div className="mx-auto w-full max-w-content flex-1 overflow-y-auto px-4 pb-6 pt-2">{children}</div>
    </div>
  );
}

function Loading() {
  return (
    <div aria-busy="true" data-testid="faq-loading" className="space-y-3">
      <div className="h-6 w-2/3 animate-pulse rounded bg-workspace-hover" />
      <div className="h-24 animate-pulse rounded bg-workspace-hover" />
    </div>
  );
}

function Retry({ onRetry }: { onRetry: () => void }) {
  const tStates = useTranslations('states');
  return (
    <button type="button" onClick={onRetry} data-testid="faq-error" className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">
      {tStates('retry')}
    </button>
  );
}

/** Every frequently asked question (messages.md, Rows): opened by See all, a sub-screen with back to Messages. */
export function FaqListScreen({ locale }: { locale: string }) {
  const t = useTranslations('messages');
  const tNav = useTranslations('nav');
  const { faq, loadFaq } = useFaq();
  return (
    <Frame testId="faq-list" back={<BackLink href={messagesHref(locale)} label={tNav('messages')} />}>
      <h1 className="mb-2 text-xl font-semibold text-workspace-text">{t('feedback.faq')}</h1>
      {faq.load === 'error' ? (
        <Retry onRetry={() => void loadFaq()} />
      ) : faq.load !== 'ready' ? (
        <Loading />
      ) : faq.items.length === 0 ? (
        <EmptyLine icon={CircleHelp}>{t('feedback.faqEmpty')}</EmptyLine>
      ) : (
        <FaqRows locale={locale} items={faq.items} />
      )}
    </Frame>
  );
}

/**
 * An answer (messages.md, An answer): the question in full, the answer as plain text (line breaks kept, nothing
 * a link, no markup), then Still need help? with Send feedback, which opens the form with this answer's kind
 * chosen. No comment, no like, no "was this helpful".
 *
 * Opened from the form (`fromForm`), back returns there with everything kept, and Send feedback goes back to
 * that same form without changing the kind the user chose.
 */
export function FaqAnswerScreen({ locale, id, fromForm }: { locale: string; id: number | null; fromForm: boolean }) {
  const t = useTranslations('messages');
  const tNav = useTranslations('nav');
  const router = useRouter();
  const { faq, loadFaq, enabled } = useFaq();
  const item = id == null ? null : faq.items.find((f) => f.id === id) ?? null;
  const gone = id == null || (enabled && faq.load === 'ready' && !item);
  useEffect(() => {
    if (gone) router.replace(messagesHref(locale));
  }, [gone, locale, router]);

  const back = fromForm ? (
    <BackLink href={feedbackFormHref(locale)} label={t('feedback.form.title')} />
  ) : (
    <BackLink href={messagesHref(locale)} label={tNav('messages')} />
  );
  return (
    <Frame testId="faq-answer" back={back}>
      {faq.load === 'error' && !item ? (
        <Retry onRetry={() => void loadFaq()} />
      ) : !item ? (
        <Loading />
      ) : (
        <article>
          <h1 className="text-sm font-medium text-workspace-secondary">{t('feedback.faq')}</h1>
          <h2 className="mt-1 break-words text-xl font-semibold text-workspace-text">{item.question}</h2>
          <p className="mt-4 whitespace-pre-wrap break-words text-base text-workspace-text">{item.answer}</p>
          <div className="mt-8">
            <p className="text-sm text-workspace-secondary">{t('feedback.stillNeedHelp')}</p>
            <Link
              href={feedbackFormHref(locale, fromForm ? null : item.category)}
              onClick={() => markNavIntent()}
              data-testid="faq-answer-new"
              className={cn(buttonVariants({ variant: 'outline' }), 'mt-2 min-h-11')}
            >
              {t('feedback.new')}
            </Link>
          </div>
        </article>
      )}
    </Frame>
  );
}
