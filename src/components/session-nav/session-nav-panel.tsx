'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  MoreVertical,
  PanelLeftClose,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';

import { AgentNavIcon, SpaceTemplateNavIcon } from '@/components/agents/agent-nav-icon';
import {
  PRIMARY_ICON_STROKE,
  SessionNavPrimaryIconButton,
} from '@/components/session-nav/session-nav-primary-chrome';
import { SpaceListScopeMenu } from '@/components/session-nav/space-list-scope-menu';
import { AgentSessionList } from '@/components/agent/agent-session-list';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { CurrentSessionsByAgent } from '@/lib/current-agent-sessions';
import { useAgentSessionList } from '@/hooks/use-agent-session-list';
import {
  formatSessionNavBadgeLabel,
} from '@/lib/session-nav-badges';
import {
  buildSessionNavRows,
  buildSessionViewRows,
  enrichSessionNavRows,
  filterSessionNavRows,
  filterSessionViewRows,
  navigateToSessionNavTarget,
  openAgentSessionTarget,
  activeConversationRowId,
  type SessionNavBadgeKind,
  type SessionNavRow,
  type SessionNavViewTab,
  type SessionViewRow,
} from '@/lib/session-nav';
import { isListedAgent } from '@/lib/agents/registry';
import { CLINIC_SPACE_ID, isArchivedSpaceTemplate } from '@/lib/spaces/constants';
import { markNavIntent } from '@/lib/perf/nav-intent';
import {
  isPrefetchableSpaceNavId,
  prefetchSpaceSwitch,
} from '@/lib/spaces/prefetch-space-switch';
import { filterSpaceNavRows, type SpaceNavFilter } from '@/lib/space-nav';
import { canRunSpaceLifecycle, type SpaceLifecycleAction } from '@/lib/spaces/lifecycle';
import { cn } from '@/lib/utils';
import type { SpaceSummary } from '@/types/spaces';

function rowLeadingIcon(
  row: SessionNavRow | SessionViewRow,
  space?: SpaceSummary | null
) {
  if (space) {
    return (
      <SpaceTemplateNavIcon
        templateId={space.template_id}
        spaceId={space.id}
      />
    );
  }
  if (row.agentId) {
    return <AgentNavIcon agentId={row.agentId} />;
  }
  if (row.id === 'clinic' || row.id === CLINIC_SPACE_ID) {
    return <AgentNavIcon agentId="clinic" />;
  }
  return <AgentNavIcon agentId={null} />;
}

interface SessionNavPanelProps {
  locale: string;
  open: boolean;
  mobileDrawer: boolean;
  /**
   * KAZI-1803 (kazispace-ui D84, Exam 0.30): the list as a drawer inside Exam's Chat mode, over the conversation and
   * under the mode switch, on every screen width. Closes like the phone drawer (Escape, choosing a row, the backdrop).
   */
  inChatDrawer?: boolean;
  viewTab: SessionNavViewTab;
  onViewTabChange: (tab: SessionNavViewTab) => void;
  expandedAgentId: string | null;
  onExpandedAgentIdChange: (agentId: string | null) => void;
  activeHubAgentId: string | null;
  sessionsByAgent: CurrentSessionsByAgent;
  isLoading?: boolean;
  fetchError?: string | null;
  actionsDisabled?: boolean;
  onClose: () => void;
  onNewSession?: (agentId: string) => void;
  onExitSession?: (agentId: string) => void;
  /** ADR-006: Spaces list mode (replaces agent/session tabs). */
  spacesMode?: boolean;
  spaceRows?: SessionNavRow[];
  spaces?: SpaceSummary[];
  onNewSpace?: () => void;
  onSpaceAction?: (spaceId: string, action: SpaceLifecycleAction) => Promise<void>;
  /** Space currently running a lifecycle action (null = none). */
  spaceActionPendingId?: string | null;
  /** Current status filter for the space list. */
  spaceFilter?: SpaceNavFilter;
  onSpaceFilterChange?: (filter: SpaceNavFilter) => void;
}

function rowBadgeText(
  badge: SessionNavBadgeKind | undefined,
  badgeDetail: string | null | undefined,
  t: ReturnType<typeof useTranslations<'sessionNav'>>
): string | null {
  if (!badge) return null;
  return formatSessionNavBadgeLabel(badge, badgeDetail, (key) => t(key));
}

function AgentRowHistory({
  agentId,
  activeSessionId,
  disabled,
  onSelect,
}: {
  agentId: string;
  activeSessionId: string | null;
  disabled?: boolean;
  onSelect: (sessionId: string) => void;
}) {
  const { sessions, isLoading } = useAgentSessionList(agentId, true);
  return (
    <div className="border-t border-workspace-hover bg-workspace-header px-1 py-1">
      <AgentSessionList
        sessions={sessions}
        activeSessionId={activeSessionId}
        isLoading={isLoading}
        disabled={disabled}
        onSelect={onSelect}
      />
    </div>
  );
}

export function SessionNavPanel({
  locale,
  open,
  mobileDrawer: phoneDrawer,
  inChatDrawer = false,
  viewTab,
  onViewTabChange,
  expandedAgentId,
  onExpandedAgentIdChange,
  activeHubAgentId,
  sessionsByAgent,
  isLoading = false,
  fetchError = null,
  actionsDisabled = false,
  onClose,
  onNewSession,
  onExitSession,
  spacesMode = false,
  spaceRows = [],
  spaces = [],
  onNewSpace,
  onSpaceAction,
  spaceActionPendingId = null,
  spaceFilter = 'active',
  onSpaceFilterChange,
}: SessionNavPanelProps) {
  // Every drawer closes on Escape and when a row is chosen; only the layout below differs.
  const mobileDrawer = phoneDrawer || inChatDrawer;
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const t = useTranslations('sessionNav');
  const tSpaces = useTranslations('spaces');
  const tNavDrawer = useTranslations('nav');
  // KAZI-1803 (Exam 0.30): opening the drawer moves focus into it (it mounts only when opened, after a lazy load).
  const chatDrawerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (inChatDrawer) chatDrawerRef.current?.focus();
  }, [inChatDrawer]);
  // It is `aria-modal`, so Tab and Shift+Tab stay inside it while it is open (ai#433 review).
  const trapChatDrawerTab = useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Tab' || !chatDrawerRef.current) return;
    const focusable = Array.from(
      chatDrawerRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => !el.closest('[hidden]'));
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === chatDrawerRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }, []);
  const [listQuery, setListQuery] = useState('');
  const [contextMenuId, setContextMenuId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const listScrollRef = useRef<HTMLUListElement>(null);

  const agentRows = useMemo(() => {
    // KAZI-1560: job/CV/interview agents are no longer offered in any list.
    const base = buildSessionNavRows(locale, t('clinic')).filter(
      (row) => !row.agentId || isListedAgent(row.agentId)
    );
    return filterSessionNavRows(enrichSessionNavRows(base, sessionsByAgent), listQuery);
  }, [listQuery, locale, sessionsByAgent, t]);

  const filteredSpaceRows = useMemo(
    () => filterSpaceNavRows(spaceRows, listQuery),
    [listQuery, spaceRows]
  );

  const sessionRows = useMemo(
    () =>
      filterSessionViewRows(
        buildSessionViewRows(locale, t('clinic'), sessionsByAgent).filter(
          (row) => !row.agentId || isListedAgent(row.agentId)
        ),
        listQuery
      ),
    [listQuery, locale, sessionsByAgent, t]
  );

  const spaceLookup = useMemo(() => {
    const map = new Map<string, SpaceSummary>();
    for (const s of spaces) map.set(s.id, s);
    return map;
  }, [spaces]);

  const hasArchivedSpaces = useMemo(
    () =>
      spaces.some(
        (s) =>
          !s.is_entry_point &&
          (s.status === 'archived' || s.status === 'deleted' || isArchivedSpaceTemplate(s.template_id))
      ),
    [spaces]
  );

  const activeId = activeConversationRowId(pathname, locale);
  const showHubActions =
    !spacesMode && Boolean(activeHubAgentId) && viewTab === 'agent';
  const listRows = spacesMode ? filteredSpaceRows : agentRows;

  const prefetchNavRow = useCallback(
    (row: SessionNavRow) => {
      if (row.disabled) return;
      if (row.href) router.prefetch(row.href);
      if (isPrefetchableSpaceNavId(row.id)) {
        prefetchSpaceSwitch(queryClient, {
          spaceId: row.id,
          masterSessionId: row.masterSessionId ?? null,
          locale,
        });
      }
    },
    [locale, queryClient, router]
  );

  const goToNavRow = useCallback(
    (row: SessionNavRow) => {
      prefetchNavRow(row);
      navigateToSessionNavTarget(router, row);
      if (mobileDrawer) onClose();
    },
    [mobileDrawer, onClose, prefetchNavRow, router]
  );

  useEffect(() => {
    if (!mobileDrawer) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileDrawer, onClose]);

  useEffect(() => {
    if (!contextMenuId) return;
    const onClick = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenuId(null);
      }
    };
    const onScroll = () => setContextMenuId(null);
    document.addEventListener('mousedown', onClick);
    const listEl = listScrollRef.current;
    listEl?.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onClick);
      listEl?.removeEventListener('scroll', onScroll);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [contextMenuId]);

  const handleFilterChange = useCallback(
    (filter: SpaceNavFilter) => {
      setListQuery('');
      onSpaceFilterChange?.(filter);
    },
    [onSpaceFilterChange]
  );

  const handleSpaceAction = useCallback(
    (spaceId: string, action: SpaceLifecycleAction) => {
      setContextMenuId(null);
      if (action === 'delete') {
        setDeleteConfirmId(spaceId);
        return;
      }
      void onSpaceAction?.(spaceId, action);
    },
    [onSpaceAction]
  );

  const handleDeleteConfirm = useCallback(() => {
    if (!deleteConfirmId) return;
    void onSpaceAction?.(deleteConfirmId, 'delete');
    setDeleteConfirmId(null);
  }, [deleteConfirmId, onSpaceAction]);

  const renderAgentRow = (row: SessionNavRow) => {
    const isActive = row.id === activeId;
    const badge = rowBadgeText(row.badge, row.badgeDetail, t);
    const canExpand = Boolean(row.agentId && row.href && !row.disabled);
    const isExpanded = canExpand && expandedAgentId === row.agentId;
    const currentSessionId =
      row.agentId && sessionsByAgent.get(row.agentId)?.session_id
        ? sessionsByAgent.get(row.agentId)!.session_id
        : null;

    return (
      <li key={row.id}>
        <div
          className={cn(
            'rounded-lg transition-colors',
            isActive && 'bg-workspace-active'
          )}
        >
          <div className="flex items-stretch">
            {canExpand ? (
              <button
                type="button"
                className="flex w-8 shrink-0 items-center justify-center text-workspace-muted hover:text-workspace-text"
                aria-label={isExpanded ? t('collapseHistory') : t('expandHistory')}
                onClick={() =>
                  onExpandedAgentIdChange(isExpanded ? null : row.agentId)
                }
              >
                {isExpanded ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </button>
            ) : (
              <span className="w-8 shrink-0" aria-hidden />
            )}
            <button
              type="button"
              disabled={row.disabled}
              onMouseEnter={() => prefetchNavRow(row)}
              onFocus={() => prefetchNavRow(row)}
              onPointerDown={() => prefetchNavRow(row)}
              onClick={() => goToNavRow(row)}
              className={cn(
                'min-w-0 flex-1 rounded-lg px-2 py-3 text-left transition-colors',
                row.disabled
                  ? 'cursor-not-allowed opacity-60'
                  : 'hover:bg-workspace-hover',
                !isActive && !row.disabled && 'text-workspace-text'
              )}
            >
              <div className="flex items-center gap-2.5">
                {rowLeadingIcon(row)}
                <span className="flex-1 truncate text-sm font-medium">
                  {row.displayName}
                </span>
              </div>
              {badge && (
                <p className="mt-0.5 pl-7 text-xs text-workspace-muted">{badge}</p>
              )}
            </button>
          </div>
          {isExpanded && row.agentId ? (
            <AgentRowHistory
              agentId={row.agentId}
              activeSessionId={currentSessionId}
              disabled={actionsDisabled}
              onSelect={(sessionId) => {
                openAgentSessionTarget(router, pathname, locale, row.agentId!, sessionId);
                if (mobileDrawer) onClose();
              }}
            />
          ) : null}
        </div>
      </li>
    );
  };

  const renderSessionRow = (row: SessionViewRow) => {
    const isClinic = row.kind === 'clinic';
    const isActive = isClinic
      ? activeId === 'clinic'
      : row.agentId != null && activeId === row.agentId;
    const badge = rowBadgeText(row.badge, row.badgeDetail, t);
    const label = row.sessionTitle
      ? `${row.displayName} · ${row.sessionTitle}`
      : row.displayName;

    return (
      <li key={row.id}>
        <button
          type="button"
          onClick={() => {
            if (!isClinic && row.agentId && row.session?.session_id) {
              openAgentSessionTarget(
                router,
                pathname,
                locale,
                row.agentId,
                row.session.session_id
              );
            } else {
              markNavIntent();
              router.push(row.href);
            }
            if (mobileDrawer) onClose();
          }}
          className={cn(
            'w-full rounded-lg px-3 py-3 text-left transition-colors',
            isActive && 'bg-workspace-active',
            'hover:bg-workspace-hover text-workspace-text'
          )}
        >
          <div className="flex items-center gap-2.5">
            {rowLeadingIcon(row)}
            <span className="flex-1 truncate text-sm font-medium">{label}</span>
          </div>
          {badge && (
            <p className="mt-0.5 pl-7 text-xs text-workspace-muted">{badge}</p>
          )}
        </button>
      </li>
    );
  };

  const panelBody = (
    <div className="flex h-full flex-col bg-white">
      <div className="border-b border-workspace-border px-2 py-1.5">
        <div className="flex items-center justify-between gap-1">
          {spacesMode ? (
            <>
              <SpaceListScopeMenu
                spaceFilter={spaceFilter}
                hasArchivedSpaces={hasArchivedSpaces}
                onFilterChange={handleFilterChange}
              />
              {onNewSpace ? (
                <SessionNavPrimaryIconButton
                  disabled={actionsDisabled}
                  onClick={onNewSpace}
                  aria-label={t('newSpace')}
                  title={t('newSpace')}
                >
                  <Plus className="h-4 w-4" strokeWidth={PRIMARY_ICON_STROKE} />
                </SessionNavPrimaryIconButton>
              ) : null}
            </>
          ) : (
            <div className="flex min-w-0 flex-1 rounded-lg bg-workspace-hover p-0.5">
              <button
                type="button"
                onClick={() => onViewTabChange('agent')}
                className={cn(
                  'flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors',
                  viewTab === 'agent'
                    ? 'bg-white text-workspace-text shadow-sm'
                    : 'text-workspace-muted'
                )}
              >
                {t('tabAgent')}
              </button>
              <button
                type="button"
                onClick={() => onViewTabChange('session')}
                className={cn(
                  'flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors',
                  viewTab === 'session'
                    ? 'bg-white text-workspace-text shadow-sm'
                    : 'text-workspace-muted'
                )}
              >
                {t('tabSession')}
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-workspace-muted hover:bg-workspace-hover"
            aria-label={t('collapsePanel')}
          >
            {mobileDrawer ? <X className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {fetchError && (
        <p className="border-b border-amber-100 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {t('refreshFailed')}
        </p>
      )}

      {/* Spaces MVP: in-list search removed (low space count); restore when space list grows. */}
      {!spacesMode ? (
      <div className="border-b border-workspace-border px-3 py-2">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-workspace-muted" />
          <input
            type="search"
            value={listQuery}
            onChange={(event) => setListQuery(event.target.value)}
            placeholder={t('panelSearchPlaceholder')}
            className="w-full rounded-lg border border-workspace-border bg-workspace-header py-2 pl-8 pr-3 text-sm text-workspace-text placeholder:text-workspace-secondary focus:border-primary focus:outline-none"
          />
        </label>
      </div>
      ) : null}

      <ul ref={listScrollRef} className="flex-1 space-y-0.5 overflow-y-auto p-1.5">
        {isLoading &&
        (spacesMode
          ? listRows.length === 0
          : viewTab === 'agent'
            ? agentRows.every((row) => !row.currentSession)
            : sessionRows.length <= 1) ? (
          Array.from({ length: 3 }).map((_, index) => (
            <li key={`skeleton-${index}`} className="rounded-lg px-3 py-2.5">
              <div className="h-4 w-3/4 animate-pulse rounded bg-workspace-hover" />
              <div className="mt-1.5 h-3 w-1/2 animate-pulse rounded bg-workspace-hover" />
            </li>
          ))
        ) : spacesMode ? (
          listRows.length === 0 ? (
            <li className="px-3 py-6 text-center text-sm text-workspace-muted">
              {t('noSearchResults')}
            </li>
          ) : (
            listRows.map((row) => {
              const isActive = row.id === activeId;
              const badge = rowBadgeText(row.badge, row.badgeDetail, t);
              const space = spaceLookup.get(row.id);
              const showMenu = space && !space.is_entry_point && !space.is_system && onSpaceAction;
              const isMenuOpen = contextMenuId === row.id;
              const rowPending = spaceActionPendingId === row.id;

              const lifecycleActions: { action: SpaceLifecycleAction; labelKey: string; icon: typeof Archive; destructive?: boolean }[] = [
                { action: 'complete', labelKey: 'lifecycleComplete', icon: CheckCircle2 },
                { action: 'archive', labelKey: 'lifecycleArchive', icon: Archive },
                { action: 'restore', labelKey: 'lifecycleRestore', icon: RotateCcw },
                { action: 'delete', labelKey: 'lifecycleDelete', icon: Trash2, destructive: true },
              ];

              return (
                <li key={row.id} className="relative">
                  <div
                    className={cn(
                      'group flex items-center rounded-lg transition-colors',
                      isActive && 'bg-workspace-active',
                      !isActive && !row.disabled && 'hover:bg-workspace-hover'
                    )}
                  >
                    <button
                      type="button"
                      disabled={row.disabled}
                      onMouseEnter={() => prefetchNavRow(row)}
                      onFocus={() => prefetchNavRow(row)}
                      onPointerDown={() => prefetchNavRow(row)}
                      onClick={() => goToNavRow(row)}
                      onContextMenu={(e) => {
                        if (!showMenu) return;
                        e.preventDefault();
                        setContextMenuId(isMenuOpen ? null : row.id);
                      }}
                      className={cn(
                        'min-w-0 flex-1 rounded-lg px-3 py-2.5 text-left min-h-11 md:min-h-0 md:px-2.5 md:py-2',
                        row.disabled && 'cursor-not-allowed opacity-60'
                      )}
                    >
                      <div className="flex items-center gap-2.5">
                        {rowLeadingIcon(row, space)}
                        <span className="flex-1 truncate text-sm font-medium text-workspace-text">
                          {row.displayName}
                        </span>
                      </div>
                      {badge ? (
                        <p className="mt-0.5 pl-6 text-[11px] leading-tight text-workspace-muted">{badge}</p>
                      ) : null}
                    </button>
                    {showMenu ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setContextMenuId(isMenuOpen ? null : row.id);
                        }}
                        className={cn(
                          'mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-workspace-muted transition-opacity',
                          'hover:bg-workspace-border hover:text-workspace-text',
                          isMenuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                        )}
                        aria-label={tSpaces('spaceActions')}
                        aria-haspopup="menu"
                        aria-expanded={isMenuOpen}
                      >
                        <MoreVertical className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                  {isMenuOpen && space ? (
                    <div
                      ref={contextMenuRef}
                      role="menu"
                      className="absolute right-2 top-full z-30 mt-1 w-44 rounded-lg border border-workspace-border bg-white py-1 shadow-lg"
                    >
                      {lifecycleActions
                        .filter(({ action }) => canRunSpaceLifecycle(space, action))
                        .map(({ action, labelKey, icon: Icon, destructive }) => (
                          <button
                            key={action}
                            type="button"
                            role="menuitem"
                            disabled={rowPending}
                            onClick={() => handleSpaceAction(space.id, action)}
                            className={cn(
                              'flex w-full items-center gap-2 px-3 py-2 text-sm transition-colors hover:bg-workspace-hover disabled:opacity-50',
                              destructive ? 'text-red-600' : 'text-workspace-text'
                            )}
                          >
                            <Icon className="h-4 w-4" />
                            {tSpaces(labelKey)}
                          </button>
                        ))}
                    </div>
                  ) : null}
                </li>
              );
            })
          )
        ) : viewTab === 'agent' ? (
          agentRows.length === 0 ? (
            <li className="px-3 py-6 text-center text-sm text-workspace-muted">
              {t('noSearchResults')}
            </li>
          ) : (
            agentRows.map(renderAgentRow)
          )
        ) : sessionRows.length === 0 ? (
          <li className="px-3 py-6 text-center text-sm text-workspace-muted">
            {t('noSearchResults')}
          </li>
        ) : (
          sessionRows.map(renderSessionRow)
        )}
      </ul>

      {showHubActions && activeHubAgentId ? (
        <div className="flex shrink-0 gap-1 border-t border-workspace-border p-2">
          {onNewSession ? (
            <button
              type="button"
              disabled={actionsDisabled}
              onClick={() => onNewSession(activeHubAgentId)}
              className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-workspace-border px-2 py-2 text-xs font-medium text-workspace-text hover:bg-workspace-hover disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {t('newSession')}
            </button>
          ) : null}
          {onExitSession ? (
            <button
              type="button"
              disabled={actionsDisabled}
              onClick={() => onExitSession(activeHubAgentId)}
              className="flex flex-1 items-center justify-center rounded-lg border border-workspace-border px-2 py-2 text-xs font-medium text-workspace-secondary hover:bg-workspace-hover disabled:opacity-50"
            >
              {t('exitSession')}
            </button>
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog
        open={deleteConfirmId != null}
        title={tSpaces('lifecycleDeleteTitle')}
        description={tSpaces('lifecycleDeleteConfirm')}
        confirmLabel={tSpaces('lifecycleDeleteAction')}
        cancelLabel={tSpaces('lifecycleDeleteCancel')}
        destructive
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteConfirmId(null)}
      />
    </div>
  );

  if (inChatDrawer) {
    return (
      <div className="absolute inset-0 z-30" data-testid="exam-space-drawer">
        <button
          type="button"
          tabIndex={-1}
          className="absolute inset-0 h-full w-full bg-black/30"
          aria-label={t('collapsePanel')}
          onClick={onClose}
        />
        <aside
          ref={chatDrawerRef}
          tabIndex={-1}
          onKeyDown={trapChatDrawerTab}
          role="dialog"
          aria-modal="true"
          aria-label={tNavDrawer('space')}
          className="absolute inset-y-0 left-0 w-[min(320px,85%)] bg-white shadow-xl outline-none"
        >
          {panelBody}
        </aside>
      </div>
    );
  }

  if (mobileDrawer) {
    return (
      <>
        <button
          type="button"
          className="fixed inset-0 z-40 bg-black/30 md:hidden"
          aria-label={t('collapsePanel')}
          onClick={onClose}
        />
        <aside className="fixed inset-y-0 left-0 z-50 w-[min(280px,85vw)] shadow-xl md:hidden">
          {panelBody}
        </aside>
      </>
    );
  }

  return (
    <aside
      aria-hidden={!open}
      className={cn(
        'hidden shrink-0 overflow-hidden border-r border-workspace-border transition-[width] duration-200 ease-out md:block',
        open ? 'w-[260px]' : 'w-0'
      )}
    >
      <div className="h-full w-[260px]">{panelBody}</div>
    </aside>
  );
}
