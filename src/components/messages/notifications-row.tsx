'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Bell, ChevronRight } from 'lucide-react';

import { Card, CardContent } from '@/components/ui/card';
import { notificationSettingsHref } from '@/lib/messages/routes';
import { useMessagesStore } from '@/lib/messages/store';

/**
 * Me → Settings → Notifications (KAZI-1603; messages.md, Notification settings in Me). Shown while Messages is
 * available on the server, which the app knows from the summary having answered: not while it answers `404`
 * (switched off), and not while it has not answered at all.
 */
export function NotificationsRow({ locale }: { locale: string }) {
  const t = useTranslations('mine');
  const available = useMessagesStore((s) => s.summary != null);
  if (!available) return null;
  return (
    <Link href={notificationSettingsHref(locale)} className="block" data-testid="me-notifications-row">
      <Card className="cursor-pointer transition-colors hover:border-primary">
        <CardContent className="flex items-center justify-between gap-3 p-4">
          <div className="flex min-w-0 items-center gap-3">
            <Bell className="h-5 w-5 text-workspace-secondary" />
            <span className="font-medium">{t('notifications')}</span>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-workspace-secondary" />
        </CardContent>
      </Card>
    </Link>
  );
}
