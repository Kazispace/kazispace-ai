'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronRight, Loader2 } from 'lucide-react';

import { feedbackCategoryName } from '@/components/messages/feedback-kind';
import { FeedbackStatusLabel } from '@/components/messages/feedback-status-label';
import { MessagesSection } from '@/components/messages/messages-section';
import { UnreadDot } from '@/components/messages/unread-dot';
import { buttonVariants } from '@/components/ui/button';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useFeedbackStore } from '@/lib/messages/feedback-store';
import { formatRowTime } from '@/lib/messages/format';
import { faqAnswerHref, faqListHref, feedbackFormHref, feedbackThreadHref } from '@/lib/messages/routes';
import { useMessagesStore } from '@/lib/messages/store';
import { markNavIntent } from '@/lib/perf/nav-intent';
import { cn } from '@/lib/utils';
import type { FaqItem, FeedbackTicket } from '@/types/messages';

/** The tab shows the first five questions in the server's order; See all opens the rest. */
export const FAQ_IN_TAB = 5;

const ACTION = 'inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline';
const ROW =
  'flex min-h-11 items-center gap-3 rounded-lg py-3 hover:bg-workspace-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/**
 * The Feedback tab (KAZI-1603; messages.md, Tabs: Feedback and Feedback in full): Frequently asked questions,
 * then My feedback, and Send feedback. A section with nothing in it says so in one line; it is never left out.
 * The two sections load on their own: one failing leaves the other working.
 *
 * Send feedback is shown whether or not the sections have anything in them, but not while Messages is
 * switched off on the server.
 */
export function FeedbackTab({ locale, active = true }: { locale: string; active?: boolean }) {
  const t = useTranslations('messages');
  const { ready, authenticated } = useAuthReady();
  const off = useMessagesStore((s) => s.off);
  const loadFaq = useFeedbackStore((s) => s.loadFaq);
  const loadMine = useFeedbackStore((s) => s.loadMine);
  // Read when the tab is shown, and again each time it is shown anew: not while another tab is in front.
  const enabled = ready && authenticated && !off && active;
  useEffect(() => {
    if (!enabled) return;
    void loadFaq();
    void loadMine();
  }, [enabled, loadFaq, loadMine]);

  return (
    <div className="space-y-6">
      {off ? null : (
        <Link
          href={feedbackFormHref(locale)}
          onClick={() => markNavIntent()}
          data-testid="feedback-new"
          className={cn(buttonVariants(), 'min-h-11 w-full sm:w-auto')}
        >
          {t('feedback.new')}
        </Link>
      )}
      <MessagesSection id="feedback-faq" title={t('feedback.faq')}>
        <FaqSection locale={locale} off={off} waiting={!ready || !authenticated} />
      </MessagesSection>
      <MessagesSection id="feedback-mine" title={t('feedback.mine')}>
        <MineSection locale={locale} off={off} waiting={!ready || !authenticated} />
      </MessagesSection>
    </div>
  );
}

function Skeleton({ testId }: { testId: string }) {
  return (
    <div aria-busy="true" data-testid={testId} className="space-y-3">
      <div className="h-11 animate-pulse rounded-lg bg-workspace-hover" />
      <div className="h-11 animate-pulse rounded-lg bg-workspace-hover" />
    </div>
  );
}

function FaqSection({ locale, off, waiting }: { locale: string; off: boolean; waiting: boolean }) {
  const t = useTranslations('messages');
  const tCommon = useTranslations('common');
  const tStates = useTranslations('states');
  const faq = useFeedbackStore((s) => s.faq);
  const loadFaq = useFeedbackStore((s) => s.loadFaq);
  if (off) return <p className="text-sm text-workspace-secondary">{t('feedback.faqEmpty')}</p>;
  if (waiting || faq.load === 'idle' || faq.load === 'loading') return <Skeleton testId="feedback-faq-loading" />;
  if (faq.load === 'error') {
    return (
      <button type="button" onClick={() => void loadFaq()} className={ACTION} data-testid="feedback-faq-error">
        {tStates('retry')}
      </button>
    );
  }
  if (faq.items.length === 0) return <p className="text-sm text-workspace-secondary">{t('feedback.faqEmpty')}</p>;
  return (
    <>
      <FaqRows locale={locale} items={faq.items.slice(0, FAQ_IN_TAB)} />
      {faq.items.length > FAQ_IN_TAB ? (
        <Link href={faqListHref(locale)} onClick={() => markNavIntent()} className={ACTION} data-testid="feedback-faq-all">
          {tCommon('seeAll')}
        </Link>
      ) : null}
    </>
  );
}

/** A question's row: the question in full and a chevron. No icon, no date. */
export function FaqRows({ locale, items, fromForm = false }: { locale: string; items: FaqItem[]; fromForm?: boolean }) {
  return (
    <ul className="divide-y divide-workspace-border">
      {items.map((item) => (
        <li key={item.id}>
          <Link
            href={faqAnswerHref(locale, item.id, { fromForm })}
            onClick={() => markNavIntent()}
            data-testid="feedback-faq-row"
            className={ROW}
          >
            <span className="min-w-0 flex-1 break-words text-base text-workspace-text">{item.question}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-workspace-secondary" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function MineSection({ locale, off, waiting }: { locale: string; off: boolean; waiting: boolean }) {
  const t = useTranslations('messages');
  const tStates = useTranslations('states');
  const mine = useFeedbackStore((s) => s.mine);
  const loadMine = useFeedbackStore((s) => s.loadMine);
  const loadMoreMine = useFeedbackStore((s) => s.loadMoreMine);
  const sentinel = useRef<HTMLDivElement>(null);

  // The next 20 at the end of the list, as in System. After a failure the user asks again (Try again).
  const canLoadMore = mine.load === 'ready' && mine.next != null && mine.more === 'idle';
  useEffect(() => {
    const el = sentinel.current;
    if (!canLoadMore || !el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void loadMoreMine();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [canLoadMore, loadMoreMine, mine.items.length]);

  if (off) return <p className="text-sm text-workspace-secondary">{t('feedback.mineEmpty')}</p>;
  if (waiting || mine.load === 'idle' || mine.load === 'loading') return <Skeleton testId="feedback-mine-loading" />;
  if (mine.load === 'error') {
    return (
      <button type="button" onClick={() => void loadMine()} className={ACTION} data-testid="feedback-mine-error">
        {tStates('retry')}
      </button>
    );
  }
  if (mine.items.length === 0) return <p className="text-sm text-workspace-secondary">{t('feedback.mineEmpty')}</p>;
  return (
    <>
      <ul className="divide-y divide-workspace-border">
        {mine.items.map((ticket) => (
          <li key={ticket.id}>
            <MineRow locale={locale} ticket={ticket} />
          </li>
        ))}
      </ul>
      {mine.next != null ? (
        <div ref={sentinel} className="flex min-h-11 items-center justify-center" data-testid="feedback-mine-more">
          {mine.more === 'error' ? (
            <button type="button" onClick={() => void loadMoreMine()} className={ACTION} data-testid="feedback-mine-more-retry">
              {tStates('retry')}
            </button>
          ) : mine.more === 'loading' ? (
            <Loader2 className="h-4 w-4 animate-spin text-workspace-muted" aria-hidden />
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/**
 * A row of My feedback: its first line, its kind and when it last changed, its status, and a dot while staff
 * have replied and the user has not opened it. It cannot be deleted. Opening the conversation is what marks
 * it read, so nothing is marked here.
 */
function MineRow({ locale, ticket }: { locale: string; ticket: FeedbackTicket }) {
  const t = useTranslations('messages');
  return (
    <Link
      href={feedbackThreadHref(locale, ticket.id)}
      onClick={() => markNavIntent()}
      data-testid="feedback-mine-row"
      data-unread={ticket.unread}
      className={ROW}
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          {ticket.unread ? (
            <>
              <UnreadDot testId="feedback-mine-row-dot" />
              <span className="sr-only">{t('unread')}</span>
            </>
          ) : null}
          <span className={cn('min-w-0 flex-1 truncate text-base text-workspace-text', ticket.unread && 'font-semibold')}>
            {ticket.subject}
          </span>
        </span>
        <span className="mt-0.5 block truncate text-xs text-workspace-secondary">
          {feedbackCategoryName(t, ticket.category)}
          {' · '}
          <time dateTime={ticket.last_message_at}>{formatRowTime(ticket.last_message_at, locale)}</time>
        </span>
      </span>
      <FeedbackStatusLabel status={ticket.status} />
      <ChevronRight className="h-4 w-4 shrink-0 text-workspace-secondary" aria-hidden />
    </Link>
  );
}
