'use client';

import { Fragment } from 'react';
import Link from 'next/link';
import { Bot, Files, PanelLeftClose, Search } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

import type { SessionNavPanelMode } from '@/lib/session-nav';
import { cn } from '@/lib/utils';
import { markNavIntent } from '@/lib/perf/nav-intent';
import {
  topLevelDestinationsFor,
  resolveTopLevelDestination,
  topLevelHref,
  type TopLevelDestination,
} from '@/lib/top-level-nav';
import { SessionIconRailCredits } from '@/components/session-nav/session-nav-primary-chrome';
import { TOP_LEVEL_ICONS } from '@/components/navigation/top-level-icons';
import { UnreadDot } from '@/components/messages/unread-dot';
import { useMessagesNavUnread } from '@/components/messages/use-messages-nav-unread';
import { radioOffered, useChinaSite } from '@/lib/china-site';

interface SessionIconRailProps {
  locale: string;
  panelOpen: boolean;
  panelMode: SessionNavPanelMode;
  /** When true (Spaces MVP), hide list search entry on the rail. */
  spacesMode?: boolean;
  /**
   * KAZI-1588 (kazispace-ui Navigation 3.2.3): false where the space list is not shown (anywhere but Exam's Chat
   * mode). The list button is then left out, since pressing it could not show anything.
   */
  spaceListAvailable?: boolean;
  onToggleAgentsPanel: () => void;
  onOpenFilesPanel: () => void;
  onOpenSearchPanel: () => void;
  onOpenMobileDrawer: () => void;
}

export function SessionIconRail({
  locale,
  panelOpen,
  panelMode,
  spacesMode = false,
  spaceListAvailable = true,
  onToggleAgentsPanel,
  onOpenFilesPanel,
  onOpenSearchPanel,
  onOpenMobileDrawer,
}: SessionIconRailProps) {
  const pathname = usePathname();
  const t = useTranslations('sessionNav');
  const tNav = useTranslations('nav');
  // The China site has no Radio (KAZI-1733, D70); hidden until the site is known, so 电台 never flashes there.
  const destinations = topLevelDestinationsFor(radioOffered(useChinaSite()));
  const activeDestination = resolveTopLevelDestination(pathname ?? '', locale);
  // Messages' unread dot (nav rail spec, States; KAZI-1603): while the three counts add up to more than zero.
  const messagesUnread = useMessagesNavUnread();

  const handleAgentsClick = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      onOpenMobileDrawer();
      return;
    }
    onToggleAgentsPanel();
  };

  const iconBtn = (
    active: boolean,
    onClick: () => void,
    label: string,
    icon: React.ReactNode
  ) => (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        'flex h-10 w-10 items-center justify-center rounded-lg text-workspace-muted transition-colors hover:bg-workspace-hover hover:text-workspace-text',
        // A panel toggle, not a destination: a neutral fill when open, never the blue pill.
        active && 'bg-workspace-hover text-workspace-text'
      )}
    >
      {icon}
    </button>
  );

  // Each destination: icon on a pill with its label below, as in the mobile tab bar
  // (kazispace-ui component "Navigation rail", D31; KAZIOP-3).
  const destinationLink = (destination: TopLevelDestination) => {
    const active = activeDestination === destination;
    const Icon = TOP_LEVEL_ICONS[destination];
    const unread = destination === 'messages' && messagesUnread;
    return (
      <Link
        href={topLevelHref(locale, destination)}
        prefetch={destination === 'exam' ? undefined : false}
        onClick={() => markNavIntent()}
        aria-current={active ? 'page' : undefined}
        aria-label={unread ? tNav('messagesUnread') : undefined}
        data-testid={`rail-${destination}`}
        className={cn(
          'group flex w-16 flex-col items-center gap-1 rounded-lg py-1.5 text-xs leading-4 transition-colors',
          active ? 'font-semibold text-workspace-text' : 'font-medium text-workspace-secondary hover:text-workspace-text'
        )}
      >
        <span
          data-testid={active ? 'rail-pill' : undefined}
          className={cn(
            'relative flex h-7 w-12 items-center justify-center rounded-full transition-colors',
            active ? 'bg-primary text-tab-bar-icon-active' : 'group-hover:bg-workspace-hover'
          )}
        >
          <Icon className="h-5 w-5" aria-hidden />
          {unread ? <UnreadDot testId="rail-messages-dot" className="absolute right-2 top-0" /> : null}
        </span>
        {tNav(destination)}
      </Link>
    );
  };

  const agentsActive = panelOpen && panelMode === 'agents';
  const filesActive = panelOpen && panelMode === 'files';
  const searchActive = panelOpen && panelMode === 'search';

  return (
    <nav
      aria-label={tNav('primary')}
      data-space-list-keep="" /* KAZI-1600: the rail's own buttons open and collapse the panel; not "outside" */
      className="hidden md:flex w-[72px] shrink-0 flex-col items-center gap-1 border-r border-workspace-border bg-workspace-bg py-3"
    >
      <Link
        href={`/${locale}`}
        onClick={() => markNavIntent()}
        className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg"
        aria-label="KaziSpace"
      >
        {/* Brand mark (kazispace-ui decisions D10); the link carries the accessible name. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/kazispace-mark.png" alt="" width={32} height={32} className="h-8 w-8" />
      </Link>

      {/* Top-level destinations, same order as the mobile tab bar (kazispace-ui D2, D36). */}
      <div className="flex flex-col items-center gap-2">
        {destinations.map((destination) => (
          <Fragment key={destination}>{destinationLink(destination)}</Fragment>
        ))}
      </div>

      <div className="my-2 h-px w-8 bg-workspace-border" aria-hidden />

      {spaceListAvailable
        ? iconBtn(agentsActive, handleAgentsClick, t('agents'), <Bot className="h-5 w-5" />)
        : null}
      {iconBtn(filesActive, onOpenFilesPanel, t('files'), <Files className="h-5 w-5" />)}
      {!spacesMode
        ? iconBtn(searchActive, onOpenSearchPanel, t('search'), <Search className="h-5 w-5" />)
        : null}

      <div className="mt-auto flex flex-col items-center gap-1">
        <SessionIconRailCredits locale={locale} />
        {panelOpen && (
          <button
            type="button"
            onClick={() => {
              if (panelMode === 'agents') onToggleAgentsPanel();
              else if (panelMode === 'files') onOpenFilesPanel();
              else onOpenSearchPanel();
            }}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-workspace-muted hover:bg-workspace-hover"
            aria-label={t('collapsePanel')}
            title={t('collapsePanel')}
          >
            <PanelLeftClose className="h-5 w-5" />
          </button>
        )}
      </div>
    </nav>
  );
}
