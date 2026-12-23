'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { markNavIntent } from '@/lib/perf/nav-intent';
import { useUIStore } from '@/lib/store';
import {
  TOP_LEVEL_DESTINATIONS,
  isTopLevelScreen,
  resolveTopLevelDestination,
  topLevelHref,
} from '@/lib/top-level-nav';
import { cn } from '@/lib/utils';
import { TOP_LEVEL_ICONS } from '@/components/navigation/top-level-icons';
import { UnreadDot } from '@/components/messages/unread-dot';
import { useMessagesNavUnread } from '@/components/messages/use-messages-nav-unread';


function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement) return true;
  return (
    target instanceof HTMLInputElement &&
    !['button', 'checkbox', 'radio', 'submit', 'reset', 'file', 'range', 'color'].includes(target.type)
  );
}

/**
 * True while a text field has focus, which on a phone means the on-screen
 * keyboard is open. The tab bar hides then, so the composer keeps its space
 * (kazispace-ui tab bar spec, "Hidden" state).
 */
function useTextEntryFocused(): boolean {
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    const onFocusIn = (event: FocusEvent) => setFocused(isTextEntry(event.target));
    const onFocusOut = () => setFocused(false);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);
  return focused;
}

/**
 * Mobile top-level navigation: Exam · Listening · Scenes · Messages · Me on every site (KAZI-1737, D72;
 * ❌ former Exam · Radio · Scenes · Messages · Me, without Radio on the China site, KAZI-1733, D70) (KAZI-1485; kazispace-ui
 * decisions D2, D36, component spec "Tab bar" 0.7). Below 768px only; desktop uses the icon rail.
 */
export function BottomTabBar({ locale }: { locale: string }) {
  const pathname = usePathname() ?? '';
  const t = useTranslations('nav');
  // The same five on every site (KAZI-1737, D72): the radio is a tab inside Listening, so 电台 is never here.
  // ❌ Former (KAZI-1733, D70): four on the China site, hidden until the site was known.
  const destinations = TOP_LEVEL_DESTINATIONS;
  const keyboardOpen = useTextEntryFocused();
  const isTelegramMiniApp = useUIStore((s) => s.isTelegramMiniApp);
  const active = resolveTopLevelDestination(pathname, locale);
  // Messages' unread dot (tab bar spec, States; KAZI-1603): while the three counts add up to more than zero.
  const messagesUnread = useMessagesNavUnread();

  // Mini programs have no app-level navigation (kazispace-ui decisions D3);
  // sub-screens (job detail, credits, …) use back navigation instead.
  if (keyboardOpen || isTelegramMiniApp || !isTopLevelScreen(pathname, locale)) return null;

  return (
    <nav
      aria-label={t('primary')}
      data-testid="bottom-tab-bar"
      className="shrink-0 border-t border-tab-bar-border bg-tab-bar-bg pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {/* Page navigation, not a tab widget: links + aria-current (kazispace-ui tab bar
          spec, "Accessibility"). Tab roles would announce "tab 1 of 5" and promise
          arrow-key movement that links do not have. */}
      <ul className="flex h-14">
        {destinations.map((destination) => {
          const Icon = TOP_LEVEL_ICONS[destination];
          const selected = destination === active;
          const unread = destination === 'messages' && messagesUnread;
          return (
            <li key={destination} className="flex min-w-0 flex-1">
              <Link
                aria-current={selected ? 'page' : undefined}
                aria-label={unread ? t('messagesUnread') : undefined}
                href={topLevelHref(locale, destination)}
                onClick={() => markNavIntent()}
                className={cn(
                  // One line, never cut short, 12px on every width (tab bar spec 0.7.2). Five cells
                  // are 64px each on a 320px phone; every label fits at 12px Inter, the widest being
                  // ru "Входящие" (60.5px). ❌ Former (0.7.1): 11px below 360px for ru "Сообщения".
                  'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 whitespace-nowrap text-xs font-medium',
                  selected ? 'text-tab-bar-item-active' : 'text-tab-bar-item'
                )}
              >
                {/* Active icon sits on a pill (tab bar spec, "Anatomy"), so the
                    current destination is not marked by colour alone. */}
                <span
                  data-testid={selected ? 'tab-bar-pill' : undefined}
                  className={cn(
                    'relative flex h-7 w-12 items-center justify-center rounded-full',
                    selected && 'bg-primary text-tab-bar-icon-active'
                  )}
                >
                  <Icon className="h-6 w-6" aria-hidden />
                  {unread ? <UnreadDot testId="tab-bar-messages-dot" className="absolute right-2 top-0" /> : null}
                </span>
                {t(destination)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
