'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { Menu } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { ConfirmAbandonSessionDialog } from '@/components/session-nav/confirm-abandon-session-dialog';
import {
  SessionNavControllerProvider,
  type SessionNavOpenOptions,
} from '@/components/session-nav/session-nav-controller';
import { SessionContextHeader } from '@/components/session-nav/session-context-header';
import { SessionIconRail } from '@/components/session-nav/session-icon-rail';
import { BottomTabBar } from '@/components/navigation/bottom-tab-bar';
import { ExamFormPanel } from '@/components/exam/exam-form-panel';
import { ExamModeSwitch } from '@/components/exam/exam-mode-switch';
import { useExamMode } from '@/hooks/use-exam-mode';
import type { ExamMode } from '@/lib/exam-mode';
import type { CurrentSet } from '@/lib/exam-form/model';
import { isTopLevelScreen, resolveTopLevelDestination } from '@/lib/top-level-nav';
import {
  loadSessionFileLibraryPanel,
  loadSessionGlobalSearchPanel,
  loadSessionNavPanel,
  loadSpaceTemplatePicker,
} from '@/lib/session-nav/load-session-nav-panels';
import { useActiveAgentSessions, ActiveAgentSessionsProvider } from '@/hooks/use-active-agent-sessions';
import { useAgentSessionActions } from '@/hooks/use-agent-session-actions';
import { useIsDesktop } from '@/hooks/use-is-desktop';
import { useSpaces } from '@/hooks/use-spaces';
import { useSessionNavState } from '@/hooks/use-session-nav-state';
import {
  resolveSurfaceFromPathname,
  getDedicatedHubAgentFromPathname,
} from '@/lib/agent-transition/surfaces';
import { findAgentEntry, getAgentLabel } from '@/lib/agents/registry';
import type { SessionNavPanelMode } from '@/lib/session-nav';
import {
  buildSpaceNavRowsFiltered,
  resolveSpaceIdFromPathname,
  type SpaceNavFilter,
} from '@/lib/space-nav';
import {
  CLINIC_SPACE_ID,
  TEMPLATE_I18N_KEYS,
  isArchivedSpaceTemplate,
  isSpacesEnabled,
} from '@/lib/spaces/constants';
import { createSpace } from '@/lib/spaces-api';
import { useSpaceLifecycle } from '@/hooks/use-space-lifecycle';
import { publishSessionNavSessionExited } from '@/lib/session-nav-events';
import { isTelegramWebApp } from '@/lib/telegram';
import { WorkspaceShellProvider } from '@/lib/workspace-shell-context';
import { useAuthStore, useUIStore } from '@/lib/store';
import { cn } from '@/lib/utils';

// KAZI-1695: Passport mode pulls in the English profile and ability code (as Studio's section did, KAZI-1171),
// so it loads as its own chunk, only when the tab is chosen.
const ExamPassportPanel = dynamic(
  () => import('@/components/exam/exam-passport-panel').then((m) => m.ExamPassportPanel),
  { ssr: false, loading: () => null }
);

// KAZI-1779: its own chunk too (it reads the English ability), only on an Exam conversation when signed in.
const StartLevelCard = dynamic(() => import('@/components/exam/start-level-card').then((m) => m.StartLevelCard), {
  ssr: false,
  loading: () => null,
});

// KAZI-1841 (Exam "Today's practice"): its own chunk, above Chat mode's content when signed in.
const TodayPracticeCard = dynamic(
  () => import('@/components/exam/today-practice-card').then((m) => m.TodayPracticeCard),
  { ssr: false, loading: () => null }
);

// KAZI-1841 (Exam "First visit · Welcome"): its own chunk, only on an Exam conversation when signed in.
const FirstVisitWelcome = dynamic(
  () => import('@/components/exam/first-visit-welcome').then((m) => m.FirstVisitWelcome),
  { ssr: false, loading: () => null }
);

interface SessionNavShellProps {
  locale: string;
  children: React.ReactNode;
}

/** Same 260px column as SessionNavPanel — no opacity hide (KAZI-578). */
function SessionNavPanelSlot() {
  return (
    <aside
      aria-hidden
      data-testid="session-nav-panel-slot"
      className="hidden w-[260px] shrink-0 overflow-hidden border-r border-workspace-border md:block"
    />
  );
}

const SessionNavPanel = dynamic(
  () => loadSessionNavPanel().then((m) => m.SessionNavPanel),
  { loading: () => <SessionNavPanelSlot /> }
);

const SessionFileLibraryPanel = dynamic(
  () => loadSessionFileLibraryPanel().then((m) => m.SessionFileLibraryPanel),
  { loading: () => <SessionNavPanelSlot /> }
);

const SessionGlobalSearchPanel = dynamic(
  () => loadSessionGlobalSearchPanel().then((m) => m.SessionGlobalSearchPanel),
  { loading: () => <SessionNavPanelSlot /> }
);

const SpaceTemplatePicker = dynamic(() =>
  loadSpaceTemplatePicker().then((m) => m.SpaceTemplatePicker)
);

export function SessionNavShell({ locale, children }: SessionNavShellProps) {
  return (
    <SessionNavShellFrame locale={locale}>{children}</SessionNavShellFrame>
  );
}

function SessionNavShellFrame({ locale, children }: SessionNavShellProps) {
  const isTelegramMiniApp = useUIStore((s) => s.isTelegramMiniApp);
  const navState = useSessionNavState();
  const panelVisible = navState.panelOpen || navState.mobileDrawerOpen;

  // Store flag alone is insufficient: a false-positive TMA init used to hide nav
  // for every desktop visitor after telegram-web-app.js loaded. Require real initData.
  if (isTelegramMiniApp && isTelegramWebApp()) {
    return (
      <ActiveAgentSessionsProvider>
        {/* KAZI-1550: no shell chrome here, but the page still has its one main landmark. */}
        <main>{children}</main>
      </ActiveAgentSessionsProvider>
    );
  }

  return (
    <ActiveAgentSessionsProvider panelOpen={panelVisible}>
      <SessionNavShellLayout locale={locale} navState={navState}>
        {children}
      </SessionNavShellLayout>
    </ActiveAgentSessionsProvider>
  );
}

function SessionNavShellLayout({
  locale,
  children,
  navState,
}: SessionNavShellProps & {
  navState: ReturnType<typeof useSessionNavState>;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const showToast = useUIStore((s) => s.showToast);
  const t = useTranslations('sessionNav');
  const tNav = useTranslations('nav');
  const tSpaces = useTranslations('spaces');
  const spacesEnabled = isSpacesEnabled();
  const isDesktop = useIsDesktop();
  const spaceRouteId = resolveSpaceIdFromPathname(pathname);
  const isClinic =
    resolveSurfaceFromPathname(pathname) === 'clinic' && !spaceRouteId;
  const activeHubAgentId = getDedicatedHubAgentFromPathname(pathname);
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [isCreatingSpace, setIsCreatingSpace] = useState(false);
  const [spaceFilter, setSpaceFilter] = useState<SpaceNavFilter>('active');
  const {
    run: runSidebarLifecycle,
    pendingSpaceId: sidebarPendingSpaceId,
  } = useSpaceLifecycle(locale);

  const {
    panelOpen,
    setPanelOpen,
    togglePanel,
    mobileDrawerOpen,
    openMobileDrawer,
    closeMobileDrawer,
    viewTab,
    setViewTab,
    expandedAgentId,
    setExpandedAgentId,
    panelMode,
    setPanelMode,
    hydrated,
  } = navState;

  const panelVisible = panelOpen || mobileDrawerOpen;
  // KAZI-1803 (kazispace-ui D84, Exam 0.30): Exam's space list is a drawer inside Chat mode on every screen width,
  // opened from a floating menu button; it is never a column beside the page. Closed on the way in.
  const [spaceDrawerOpen, setSpaceDrawerOpen] = useState(false);
  const listDataWanted = panelVisible || spaceDrawerOpen;
  // First paint: icon rail + center only. Mount the heavy list after
  // hydration, and only when desktop open/pinned or the mobile drawer is open.
  // KAZI-1600: Exam's Chat mode opens the list on the way in (the effect below), but no longer forces it to stay:
  // a click or Tab outside it, or the rail's collapse button, hides it. ❌ Former: `(panelOpen || pinNavPanel)`, which
  // kept it on screen in Chat mode whatever `panelOpen` said.
  const mountDesktopPanel = hydrated && isDesktop && panelOpen;
  const mountMobilePanel = hydrated && mobileDrawerOpen;
  const mountSideSurface = mountDesktopPanel || mountMobilePanel;
  const desktopPanelOpen = mountDesktopPanel;
  const contextHeaderSpaceId =
    spaceRouteId ?? (isClinic && spacesEnabled ? CLINIC_SPACE_ID : null);
  // The conversation header belongs to Chat only; Assets and Me have their own page
  // headers (unknown paths such as /mine otherwise resolve to the clinic surface).
  // Chat's top-level screens own the conversation list and its header; Assets, Me
  // and sub-screens (credits, jobs, …) do not (kazispace-ui navigation pattern).
  const onChatTopLevel =
    resolveTopLevelDestination(pathname, locale) === 'exam' && isTopLevelScreen(pathname, locale);
  const showContextHeader =
    onChatTopLevel &&
    (isClinic || Boolean(contextHeaderSpaceId) || Boolean(activeHubAgentId));

  // ❌ Former (KAZI-1588 / KAZI-1600): Exam's Chat mode opened the list beside the page on the way in.
  // Spaces on still needs agent sessions: Hub routes + Session Nav agent tab.
  // Space Context Header no longer consumes them (KAZI-195); do not gate with
  // `enabled: !spacesEnabled` — that would break /cv|/interview|/english history.
  const { sessionsByAgent, isLoading, error, refresh } = useActiveAgentSessions({
    panelOpen: listDataWanted,
  });
  const {
    spaces,
    isLoading: spacesLoading,
    error: spacesError,
    refresh: refreshSpaces,
  } = useSpaces({ panelOpen: listDataWanted, locale });

  const {
    requestNewSession,
    confirmAbandonAndNew,
    cancelConfirmAbandon,
    exitSession,
    confirmAgentId,
    isBusy,
  } = useAgentSessionActions(locale);

  const closePanel = useCallback(() => {
    if (mobileDrawerOpen) closeMobileDrawer();
    else setPanelOpen(false);
  }, [closeMobileDrawer, mobileDrawerOpen, setPanelOpen]);

  const openPanelMode = useCallback(
    (mode: SessionNavPanelMode) => {
      const isSameMode = panelMode === mode;
      if (isSameMode && panelVisible) {
        closePanel();
        return;
      }
      setPanelMode(mode);
      if (!isDesktop) {
        openMobileDrawer();
      } else {
        setPanelOpen(true);
      }
    },
    [closePanel, isDesktop, openMobileDrawer, panelMode, panelVisible, setPanelMode, setPanelOpen]
  );

  const openPanel = useCallback(
    (options?: SessionNavOpenOptions) => {
      // KAZI-1803 (D84): the space list opens as Chat mode's drawer.
      setSpaceDrawerOpen(true);
      if (options?.viewTab) setViewTab(options.viewTab);
      if (options?.expandAgentId !== undefined) {
        setExpandedAgentId(options.expandAgentId);
      }
    },
    [setExpandedAgentId, setViewTab]
  );

  const handleToggleAgentsPanel = useCallback(() => {
    if (panelMode !== 'agents') {
      openPanelMode('agents');
      return;
    }
    if (!isDesktop) {
      if (mobileDrawerOpen) closeMobileDrawer();
      else openMobileDrawer();
      return;
    }
    togglePanel();
  }, [
    closeMobileDrawer,
    isDesktop,
    mobileDrawerOpen,
    openMobileDrawer,
    openPanelMode,
    panelMode,
    togglePanel,
  ]);

  const handleRequestNewSession = useCallback(
    async (agentId: string) => {
      const result = await requestNewSession(agentId);
      if (result.ok) {
        const agent = findAgentEntry(agentId);
        const agentName = agent ? getAgentLabel(agent, locale, 'name') : agentId;
        showToast(t('newSessionStarted', { agent: agentName }), 'info');
        void refresh(true);
        return;
      }
      if ('needsConfirm' in result && result.needsConfirm) return;
      showToast('error' in result && result.error ? result.error : t('newSessionFailed'), 'error');
    },
    [locale, refresh, requestNewSession, showToast, t]
  );

  const handleConfirmAbandon = useCallback(async () => {
    const result = await confirmAbandonAndNew();
    if (result.ok) {
      const agent = confirmAgentId
        ? findAgentEntry(confirmAgentId)
        : undefined;
      const agentName = agent
        ? getAgentLabel(agent, locale, 'name')
        : confirmAgentId ?? '';
      showToast(t('newSessionStarted', { agent: agentName }), 'info');
      void refresh(true);
      return;
    }
    showToast('error' in result && result.error ? result.error : t('newSessionFailed'), 'error');
  }, [confirmAbandonAndNew, confirmAgentId, locale, refresh, showToast, t]);

  const handleExitSession = useCallback(
    async (agentId: string) => {
      const res = await exitSession(agentId);
      if (res.success) {
        publishSessionNavSessionExited(agentId);
        showToast(t('exitSessionDone'), 'info');
        void refresh(true);
        return;
      }
      showToast(res.error ?? t('exitSessionFailed'), 'error');
    },
    [exitSession, refresh, showToast, t]
  );

  const spaceNavRows = useMemo(
    () =>
      spacesEnabled
        ? buildSpaceNavRowsFiltered(spaces, locale, t('clinic'), spaceFilter, (templateId) => {
            // D39: a name nobody chose shows as the space type's own name.
            const keys = TEMPLATE_I18N_KEYS[templateId];
            return keys ? tSpaces(keys.title) : null;
          })
        : [],
    [locale, spaceFilter, spaces, spacesEnabled, t, tSpaces]
  );

  // P2-3: if Archived tab is empty after restore/delete, fall back to Current.
  useEffect(() => {
    if (spaceFilter !== 'archived') return;
    const hasArchived = spaces.some(
      (s) =>
        !s.is_entry_point &&
        (s.status === 'archived' || s.status === 'deleted' || isArchivedSpaceTemplate(s.template_id))
    );
    if (!hasArchived) setSpaceFilter('active');
  }, [spaceFilter, spaces]);

  const handleSidebarSpaceAction = useCallback(
    async (spaceId: string, action: Parameters<typeof runSidebarLifecycle>[1]) => {
      const result = await runSidebarLifecycle(spaceId, action);
      if (result.ok) {
        void refreshSpaces(true);
      }
    },
    [refreshSpaces, runSidebarLifecycle]
  );

  // KAZI-675: guests could open the full template picker (createSpace would
  // then fail with an auth error toast after they'd already picked one) --
  // the other specialist entry points on Clinic's first screen gate up
  // front instead. Match that: send a guest straight to login, same as the
  // rest of the app's "requires auth" click handlers (a plain router.push,
  // not a popup window -- those get blocked by browsers guests won't know
  // how to unblock).
  const handleNewSpace = useCallback(() => {
    if (!isLoggedIn) {
      router.push(`/${locale}/login`);
      return;
    }
    setTemplatePickerOpen(true);
  }, [isLoggedIn, locale, router]);

  const handleCreateSpace = useCallback(
    async (templateId: string) => {
      setIsCreatingSpace(true);
      const res = await createSpace({ template_id: templateId });
      setIsCreatingSpace(false);
      if (!res.success || !res.data) {
        showToast(res.error ?? tSpaces('createFailed'), 'error');
        return;
      }
      setTemplatePickerOpen(false);
      void refreshSpaces(true);
      router.push(`/${locale}/spaces/${encodeURIComponent(res.data.id)}`);
    },
    [locale, refreshSpaces, router, showToast, tSpaces]
  );

  const controllerValue = useMemo(
    () => ({
      openPanel,
      requestNewSession: (agentId: string) => {
        void handleRequestNewSession(agentId);
      },
    }),
    [handleRequestNewSession, openPanel]
  );

  // Exam's Chat / Form switch covers every conversation in Exam (kazispace-ui D38, Exam 0.2).
  // Form replaces the conversation and the space list while it shows; both stay mounted.
  const [examMode, setExamMode] = useExamMode();
  // KAZI-1588 (kazispace-ui Navigation 3.2.3, D38): the space list is shown only beside Exam's Chat mode. Form mode,
  // Radio, Scenes, Messages and Me (Studio included) show none. `panelOpen` is kept as it was, so coming back to
  // Chat shows the list again. ❌ Former: once opened it stayed beside every destination.
  const spaceListHere = spaceListShown(onChatTopLevel, examMode);
  // KAZI-1803 (kazispace-ui D84, Exam 0.30): the space list is never a page column. ❌ Former (KAZI-1588, KAZI-1600,
  // D61): `showAgentsPanel` put it beside the page on desktop (collapsing on an outside click or Tab) and in a sheet
  // on a phone.
  const showFilesPanel = mountSideSurface && panelMode === 'files';
  const showSearchPanel = mountSideSurface && panelMode === 'search';
  // Leaving Chat mode (or Exam) closes the drawer; coming back shows the button, not the open drawer.
  useEffect(() => {
    if (!spaceListHere) setSpaceDrawerOpen(false);
  }, [spaceListHere]);
  const closeSpaceDrawer = useCallback(() => setSpaceDrawerOpen(false), []);
  const spaceDrawer = spaceListHere ? (
    <ExamSpaceDrawer
      open={spaceDrawerOpen && hydrated}
      onOpen={() => setSpaceDrawerOpen(true)}
      buttonLabel={tNav('space')}
    >
      <SessionNavPanel
        locale={locale}
        open
        mobileDrawer={false}
        inChatDrawer
        viewTab={viewTab}
        onViewTabChange={setViewTab}
        expandedAgentId={expandedAgentId}
        onExpandedAgentIdChange={setExpandedAgentId}
        activeHubAgentId={activeHubAgentId}
        sessionsByAgent={sessionsByAgent}
        isLoading={spacesEnabled ? spacesLoading : isLoading}
        fetchError={spacesEnabled ? spacesError : error}
        actionsDisabled={isBusy || isCreatingSpace}
        onClose={closeSpaceDrawer}
        onNewSession={(agentId) => void handleRequestNewSession(agentId)}
        onExitSession={(agentId) => void handleExitSession(agentId)}
        spacesMode={spacesEnabled}
        spaceRows={spaceNavRows}
        spaces={spaces}
        onNewSpace={handleNewSpace}
        onSpaceAction={handleSidebarSpaceAction}
        spaceActionPendingId={sidebarPendingSpaceId}
        spaceFilter={spaceFilter}
        onSpaceFilterChange={setSpaceFilter}
      />
    </ExamSpaceDrawer>
  ) : null;

  return (
    <SessionNavControllerProvider value={controllerValue}>
      {/* Provider wraps floating sheets too — Clinic/Space shells must see embedded=true. */}
      <WorkspaceShellProvider>
      <div className="flex h-[100dvh] w-full overflow-hidden bg-workspace-bg">
        <SessionIconRail
          locale={locale}
          panelOpen={panelVisible && panelMode !== 'agents'}
          // KAZI-1803 (D84): the rail has no space-list button; Chat mode's floating button opens the drawer.
          spaceListAvailable={false}
          panelMode={panelMode}
          spacesMode={spacesEnabled}
          onToggleAgentsPanel={handleToggleAgentsPanel}
          onOpenFilesPanel={() => openPanelMode('files')}
          onOpenSearchPanel={() => openPanelMode('search')}
          onOpenMobileDrawer={() => openPanelMode('agents')}
        />


        {showFilesPanel ? (
          <SessionFileLibraryPanel
            locale={locale}
            open={desktopPanelOpen}
            mobileDrawer={mobileDrawerOpen}
            onClose={closePanel}
          />
        ) : null}

        {showSearchPanel ? (
          <SessionGlobalSearchPanel
            locale={locale}
            open={desktopPanelOpen}
            mobileDrawer={mobileDrawerOpen}
            onClose={closePanel}
          />
        ) : null}

        <WorkspaceCenterColumn
          locale={locale}
          showContextHeader={showContextHeader}
          sessionsByAgent={sessionsByAgent}
          contextHeaderSpaceId={contextHeaderSpaceId}
          spaceDrawer={spaceDrawer}
          examMode={onChatTopLevel ? examMode : null}
          onExamModeChange={setExamMode}
        >
          {children}
        </WorkspaceCenterColumn>
      </div>

      {templatePickerOpen ? (
        <SpaceTemplatePicker
          open={templatePickerOpen}
          isCreating={isCreatingSpace}
          onClose={() => setTemplatePickerOpen(false)}
          onSelect={(templateId) => void handleCreateSpace(templateId)}
        />
      ) : null}

      <ConfirmAbandonSessionDialog
        open={Boolean(confirmAgentId)}
        agentId={confirmAgentId}
        locale={locale}
        onConfirm={() => void handleConfirmAbandon()}
        onCancel={cancelConfirmAbandon}
      />
      </WorkspaceShellProvider>
    </SessionNavControllerProvider>
  );
}

const examPanelId = (mode: ExamMode) => `exam-mode-panel-${mode}`;

/**
 * KAZI-1588 (kazispace-ui Navigation 3.2.3, D38): whether the space list may show here — only on Exam's top-level
 * screen in Chat mode. Everywhere else (Form mode, Radio, Scenes, Messages, Me and its sub-screens) it stays hidden,
 * whatever was left open.
 */
export function spaceListShown(onExamTopLevel: boolean, examMode: ExamMode | null): boolean {
  // Only beside Chat: Level Sprint and (since Exam 0.17, KAZI-1695) Ability passport replace the list.
  return onExamTopLevel && (examMode === null || examMode === 'chat');
}

/** Exported for tests (KAZI-1755: Passport mode's two actions switch Exam's mode). */
export function WorkspaceCenterColumn({
  locale,
  showContextHeader,
  sessionsByAgent,
  contextHeaderSpaceId,
  spaceDrawer = null,
  examMode,
  onExamModeChange,
  children,
}: {
  locale: string;
  showContextHeader: boolean;
  sessionsByAgent: ReturnType<typeof useActiveAgentSessions>['sessionsByAgent'];
  contextHeaderSpaceId: string | null;
  /** KAZI-1803 (D84): Chat mode's floating menu button and space drawer, inside the Chat tab panel. */
  spaceDrawer?: React.ReactNode;
  /** Exam's mode on an Exam conversation; null elsewhere (no switch). */
  examMode: ExamMode | null;
  onExamModeChange: (mode: ExamMode) => void;
  children: React.ReactNode;
}) {
  const tExamMode = useTranslations('exam.mode');
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  // KAZI-1841: the welcome covers Exam below the header; what it covers cannot be reached until it closes.
  const welcomeOpen = useUIStore((s) => s.examWelcomeOpen) && examMode !== null;
  // The first set the welcome created: Level Sprint opens its Practice screen.
  const [firstSet, setFirstSet] = useState<CurrentSet | null>(null);
  // Handed over once: leaving Level Sprint and coming back shows its home page, not the first set again.
  useEffect(() => {
    if (examMode !== 'form') setFirstSet(null);
  }, [examMode]);
  // `inert` as a DOM property: React 18 does not pass the attribute through.
  const coveredRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (coveredRef.current) coveredRef.current.inert = welcomeOpen;
  }, [welcomeOpen]);
  const openFirstSet = useCallback(
    (set: CurrentSet) => {
      setFirstSet(set);
      onExamModeChange('form');
    },
    [onExamModeChange]
  );
  // Every mode but Chat replaces the conversation (Level Sprint, and since Exam 0.17 Ability passport, D67).
  const examPage = examMode === 'form' || examMode === 'passport' ? examMode : null;

  return (
    <div className="relative flex min-w-0 flex-1 min-h-0 flex-col">
      {/* KAZI-1803 (D84): no menu bar or header menu button; the space list opens from Chat mode's floating button.
          ❌ Former (D24): a phone-only menu button in the context header, or in a bar of its own without one. */}
      <div className="flex min-h-0 min-w-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {showContextHeader ? (
            <SessionContextHeader
              locale={locale}
              sessionsByAgent={sessionsByAgent}
              spaceId={contextHeaderSpaceId}
              // KAZI-1510 (Owen: "标题可以固定"): Form mode shows the Form tab's name, not the last chat's name;
              // Passport mode its own tab's name (kazispace-ui Exam 0.17, same rule).
              fixedTitle={examPage ? tExamMode(examPage) : null}
            />
          ) : null}
          <div className="relative flex min-h-0 flex-1 flex-col">
          <div
            className="flex min-h-0 flex-1 flex-col"
            ref={coveredRef}
            data-testid="exam-covered"
            aria-hidden={welcomeOpen || undefined}
          >
          {examMode ? (
            <ExamModeSwitch mode={examMode} onChange={onExamModeChange} panelId={examPanelId} />
          ) : null}
          {/* KAZI-1550: the page's one main landmark, owned here; pages inside the shell use plain containers.
              It never carries another role and is never hidden, so Exam mode keeps a main landmark too: the
              Chat and Form tab panels (KAZI-1493, KAZI-1510) sit inside it, with their ids, roles and labels unchanged. */}
          <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {/* KAZI-1779 (Exam 0.26 "Starting point"): above Chat and Level Sprint, not in Passport mode. */}
            {examMode && isLoggedIn ? <StartLevelCard shown={examMode !== 'passport'} /> : null}
            {/* KAZI-1841 (Exam 0.33 "Today's practice"): in Chat mode here; Level Sprint shows it on its own home page,
                and it is not shown while a set is in progress (Start would open a second one). */}
            {examMode === 'chat' && isLoggedIn ? (
              <TodayPracticeCard locale={locale} onStarted={openFirstSet} />
            ) : null}
            <div
              id={examMode ? examPanelId('chat') : undefined}
              role={examMode ? 'tabpanel' : undefined}
              aria-labelledby={examMode ? 'exam-mode-tab-chat' : undefined}
              hidden={examPage !== null}
              className={cn('relative min-h-0 flex-1 overflow-hidden', examPage !== null && 'hidden')}
            >
              {children}
              {examPage === null ? spaceDrawer : null}
            </div>
            {examMode === 'form' ? (
              // Form mode (KAZI-1493; kazispace-ui Exam 0.7.2): a preset conversation shown as a form.
              <div
                id={examPanelId('form')}
                role="tabpanel"
                aria-labelledby="exam-mode-tab-form"
                data-testid="exam-form-panel"
                className="min-h-0 flex-1 overflow-y-auto bg-gray-bg px-4 py-6"
              >
                <ExamFormPanel locale={locale} firstSet={firstSet} onPassport={() => onExamModeChange('passport')} />
              </div>
            ) : null}
            {examMode === 'passport' ? (
              // Passport mode (KAZI-1695; kazispace-ui Exam 0.17 "Passport mode", D67): the English passport, moved
              // here from Studio. Its two actions switch to Chat and, since Exam 0.19 (KAZI-1755), to Form (Level Sprint).
              <div
                id={examPanelId('passport')}
                role="tabpanel"
                aria-labelledby="exam-mode-tab-passport"
                data-testid="exam-passport-panel"
                className="min-h-0 flex-1 overflow-y-auto bg-gray-bg px-4 py-6"
              >
                <ExamPassportPanel
                  authenticated={isLoggedIn}
                  onPractise={() => onExamModeChange('chat')}
                  onSprint={() => onExamModeChange('form')}
                />
              </div>
            ) : null}
          </main>
          </div>
          {/* KAZI-1841 (Exam "First visit · Welcome", D90): over the mode switch and Exam's content, in any mode. */}
          {examMode && isLoggedIn ? <FirstVisitWelcome locale={locale} onStarted={openFirstSet} /> : null}
          </div>
        </div>
        {/* ❌ Former: a column for the Studio panel beside the chat. ✅ KAZI-1584 (D64): the panel is gone. */}
      </div>
      <BottomTabBar locale={locale} />
    </div>
  );
}

/**
 * KAZI-1803 (kazispace-ui D84, Exam 0.30 Platform notes, Web): a round menu button floating 8px from the top left of
 * the conversation, and the space list as a drawer from the left over the dimmed conversation. Focus moves back to the
 * button on close.
 */
export function ExamSpaceDrawer({
  open,
  onOpen,
  buttonLabel,
  children,
}: {
  open: boolean;
  onOpen: () => void;
  buttonLabel: string;
  children: ReactNode;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  // The drawer focuses itself when it mounts (SessionNavPanel, `inChatDrawer`); closing returns focus here.
  useEffect(() => {
    if (!open && wasOpen.current) buttonRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  return (
    <>
      {!open ? (
        <button
          ref={buttonRef}
          type="button"
          onClick={onOpen}
          aria-label={buttonLabel}
          aria-haspopup="dialog"
          data-testid="exam-space-menu-button"
          className="absolute left-[6px] top-[6px] z-20 flex h-11 w-11 items-center justify-center rounded-full"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-workspace-text shadow-md hover:bg-workspace-hover">
            <Menu className="h-5 w-5" aria-hidden />
          </span>
        </button>
      ) : null}
      {open ? children : null}
    </>
  );
}
