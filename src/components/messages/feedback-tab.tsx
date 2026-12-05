'use client';

import { useTranslations } from 'next-intl';

import { MessagesSection } from '@/components/messages/messages-section';

/**
 * The Feedback tab (messages.md, Tabs: Feedback): two sections, Frequently asked questions then My feedback.
 * A section with nothing in it says so in one line; it is never left out.
 *
 * KAZI-1603, first part: the sections and their empty lines only. The questions, the user's feedback and
 * Send feedback come with the Feedback screens (Feedback in full); until then nothing here asks the server.
 */
export function FeedbackTab() {
  const t = useTranslations('messages');
  return (
    <div className="space-y-6">
      <MessagesSection id="feedback-faq" title={t('feedback.faq')}>
        <p className="text-sm text-workspace-secondary">{t('feedback.faqEmpty')}</p>
      </MessagesSection>
      <MessagesSection id="feedback-mine" title={t('feedback.mine')}>
        <p className="text-sm text-workspace-secondary">{t('feedback.mineEmpty')}</p>
      </MessagesSection>
    </div>
  );
}
