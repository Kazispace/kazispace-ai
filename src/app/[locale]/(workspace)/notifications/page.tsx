'use client';

import { NotificationSettings } from '@/components/messages/notification-settings';

/** KAZI-1603: the notification settings (kazispace-ui messages.md, Notification settings in Me). */
export default function NotificationSettingsPage({ params }: { params: { locale: string } }) {
  return <NotificationSettings locale={params.locale} />;
}
