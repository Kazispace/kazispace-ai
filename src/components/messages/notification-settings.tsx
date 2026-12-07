'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { BackLink } from '@/components/navigation/back-link';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { getNotificationSettings, isMessagesOff, putNotificationSetting } from '@/lib/messages/api';
import { useUIStore } from '@/lib/store';
import { topLevelHref } from '@/lib/top-level-nav';
import { cn } from '@/lib/utils';
import type { NotificationSettings as Settings, NotificationSwitch } from '@/types/messages';
import { LIST_GROUP, STATIC_ROW } from '@/components/messages/list-group';

const SWITCHES = ['learning', 'reward', 'activity', 'security'] as const;

/**
 * Notification settings (KAZI-1603; messages.md, Notification settings in Me): a sub-screen of Me with four
 * switches. A switch changes at once and is saved without a Save button; if saving fails it goes back, with
 * a toast. Off means not sent: nothing here is about push, and Messages has none.
 *
 * Account security is shown on and cannot be changed: the app never sends it, and shows it on whatever the
 * server returns.
 *
 * While Messages is switched off on the server (`404`) there is no such screen: the app returns to Me.
 */
export function NotificationSettings({ locale }: { locale: string }) {
  const t = useTranslations('mine');
  const tNav = useTranslations('nav');
  const tStates = useTranslations('states');
  const router = useRouter();
  const { ready, authenticated } = useAuthReady();
  const showToast = useUIStore((s) => s.showToast);
  const [load, setLoad] = useState<'loading' | 'ready' | 'error'>('loading');
  const [settings, setSettings] = useState<Settings | null>(null);
  /** Switches with a save on its way: a second tap waits, so two saves cannot land out of order. */
  const [saving, setSaving] = useState<ReadonlySet<NotificationSwitch>>(new Set());
  const meHref = topLevelHref(locale, 'me');

  const read = useCallback(async () => {
    setLoad('loading');
    const res = await getNotificationSettings();
    if (res.success && res.data) {
      setSettings(res.data);
      setLoad('ready');
    } else if (isMessagesOff(res)) {
      router.replace(meHref);
    } else {
      setLoad('error');
    }
  }, [meHref, router]);
  const enabled = ready && authenticated;
  useEffect(() => {
    if (enabled) void read();
  }, [enabled, read]);

  const change = async (name: NotificationSwitch, on: boolean) => {
    if (saving.has(name)) return;
    setSaving((cur) => new Set(cur).add(name));
    setSettings((cur) => (cur ? { ...cur, [name]: on } : cur));
    const res = await putNotificationSetting(name, on);
    if (!res.success) {
      setSettings((cur) => (cur ? { ...cur, [name]: !on } : cur));
      showToast(tStates('retry'), 'error');
    }
    setSaving((cur) => {
      const next = new Set(cur);
      next.delete(name);
      return next;
    });
  };

  return (
    <div className="h-full overflow-y-auto bg-workspace-bg" data-testid="notification-settings">
      <div className="mx-auto max-w-content px-4 pt-2">
        <BackLink href={meHref} label={tNav('me')} />
      </div>
      <div className="mx-auto max-w-content px-4 pb-6 pt-2">
        <h1 className="mb-4 text-xl font-semibold text-workspace-text">{t('notifications')}</h1>
        {load === 'error' ? (
          <button
            type="button"
            onClick={() => void read()}
            data-testid="notification-settings-error"
            className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
          >
            {tStates('retry')}
          </button>
        ) : load === 'loading' || !settings ? (
          <div aria-busy="true" data-testid="notification-settings-loading" className="space-y-3">
            <div className="h-14 animate-pulse rounded-xl bg-workspace-hover" />
            <div className="h-14 animate-pulse rounded-xl bg-workspace-hover" />
          </div>
        ) : (
          <>
            <ul className={LIST_GROUP}>
              {SWITCHES.map((name) => {
                const locked = name === 'security';
                const checked = locked ? true : settings[name];
                const hintId = `notification-${name}-hint`;
                return (
                  <li key={name} className={cn(STATIC_ROW, 'justify-between gap-4')}>
                    <span className="min-w-0">
                      <span className="block text-base text-workspace-text">{t(`notificationSettings.${name}`)}</span>
                      <span id={hintId} className="mt-0.5 block text-xs text-workspace-secondary">
                        {t(`notificationSettings.${name}Hint`)}
                      </span>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={checked}
                      aria-label={t(`notificationSettings.${name}`)}
                      aria-describedby={hintId}
                      // Announced as on and unavailable; its line gives the reason. Still reachable with a keyboard.
                      aria-disabled={locked || undefined}
                      onClick={locked ? undefined : () => void change(name, !checked)}
                      data-testid={`notification-switch-${name}`}
                      className={cn(
                        // The control is 44px tall; the track inside it is the usual 28px.
                        'flex h-11 w-12 shrink-0 items-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                        locked && 'cursor-not-allowed opacity-60'
                      )}
                    >
                      <span
                        className={cn(
                          'relative inline-flex h-7 w-12 items-center rounded-full transition-colors',
                          checked ? 'bg-primary' : 'bg-workspace-placeholder'
                        )}
                      >
                        <span
                          className={cn(
                            'inline-block h-5 w-5 rounded-full bg-white shadow transition-transform',
                            checked ? 'translate-x-6' : 'translate-x-1'
                          )}
                        />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-4 text-xs text-workspace-secondary">{t('notificationSettings.note')}</p>
          </>
        )}
      </div>
    </div>
  );
}
