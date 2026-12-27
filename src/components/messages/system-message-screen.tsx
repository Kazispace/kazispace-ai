'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { useBrandText } from '@/components/site-brand';
import { systemKindOf } from '@/components/messages/system-kind';
import { BackLink } from '@/components/navigation/back-link';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { formatFullTime } from '@/lib/messages/format';
import { messagesHref } from '@/lib/messages/routes';
import { useMessagesStore } from '@/lib/messages/store';
import { useUIStore } from '@/lib/store';

/**
 * A system message (KAZI-1603; messages.md, A message): a sub-screen with back to Messages and no tab row.
 * Drawn from the row the list already holds; there is no request for one message. Opened at its own address
 * with no list held (a reload), the list is read first; a message that is not in it is gone, and the app
 * returns to Messages. So does an address whose id is not a whole number (`id` null): it names no message.
 *
 * Plain text: line breaks are kept, nothing in it is a link, no markup is rendered. No reply, like or comment.
 */
export function SystemMessageScreen({ locale, id }: { locale: string; id: number | null }) {
  const t = useTranslations('messages');
  const tNav = useTranslations('nav');
  const tStates = useTranslations('states');
  const brandText = useBrandText(locale);
  const router = useRouter();
  const { ready, authenticated } = useAuthReady();
  const load = useMessagesStore((s) => s.system.load);
  const message = useMessagesStore((s) => s.system.items.find((m) => m.id === id) ?? null);
  const loadSystem = useMessagesStore((s) => s.loadSystem);
  const markSystemRead = useMessagesStore((s) => s.markSystemRead);
  const deleteSystem = useMessagesStore((s) => s.deleteSystem);
  const showToast = useUIStore((s) => s.showToast);

  const enabled = ready && authenticated;
  useEffect(() => {
    if (enabled && id != null && load === 'idle') void loadSystem();
  }, [enabled, id, load, loadSystem]);
  const gone = id == null || (enabled && load === 'ready' && !message);
  useEffect(() => {
    if (gone) router.replace(messagesHref(locale));
  }, [gone, locale, router]);
  // Opened at its own address, the row was never tapped: it is read here.
  const unread = message != null && !message.read;
  useEffect(() => {
    if (unread && id != null) markSystemRead(id);
  }, [unread, id, markSystemRead]);

  const remove = () => {
    if (id == null) return;
    // The app goes back to the list at once; if the server refuses, the row comes back there.
    void deleteSystem(id).then((ok) => {
      if (!ok) showToast(tStates('retry'), 'error');
    });
    router.push(messagesHref(locale));
  };

  return (
    <div className="flex h-full flex-col bg-workspace-bg" data-testid="system-message">
      <header className="shrink-0">
        <div className="mx-auto flex w-full max-w-content items-center justify-between gap-3 px-4">
          <BackLink href={messagesHref(locale)} label={tNav('messages')} />
          {message?.deletable ? (
            <button
              type="button"
              onClick={remove}
              data-testid="system-message-delete"
              className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
            >
              {t('system.delete')}
            </button>
          ) : null}
        </div>
      </header>
      <div className="mx-auto w-full max-w-content flex-1 overflow-y-auto px-4 pb-6 pt-2">
        {load === 'error' && !message ? (
          <button
            type="button"
            onClick={() => void loadSystem()}
            data-testid="system-message-error"
            className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
          >
            {tStates('retry')}
          </button>
        ) : !message ? (
          <div aria-busy="true" data-testid="system-message-loading" className="space-y-3">
            <div className="h-6 w-2/3 animate-pulse rounded bg-workspace-hover" />
            <div className="h-24 animate-pulse rounded bg-workspace-hover" />
          </div>
        ) : (
          <article>
            <h1 className="text-sm font-medium text-workspace-secondary">{t(`system.kind.${systemKindOf(message.category)}`)}</h1>
            <h2 className="mt-1 break-words text-xl font-semibold text-workspace-text">{brandText(message.title)}</h2>
            <time dateTime={message.created_at} className="mt-1 block text-xs text-workspace-secondary">
              {formatFullTime(message.created_at, locale)}
            </time>
            {message.body ? (
              <p className="mt-4 whitespace-pre-wrap break-words text-base text-workspace-text">{message.body}</p>
            ) : null}
          </article>
        )}
      </div>
    </div>
  );
}
