'use client';

import dynamic from 'next/dynamic';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';

import { useIsDesktop } from '@/hooks/use-is-desktop';
import { publishSessionNavChatSideRailOpen } from '@/lib/session-nav-events';
import { useEmbeddedInWorkspaceShell } from '@/lib/workspace-shell-context';
import { useWorkspaceRailPortal } from '@/lib/workspace-rail-portal';
import { cn } from '@/lib/utils';

/** KAZI-565: the rail only loads when opened — keep it out of Clinic/Space first paint. */
const WorkspaceRail = dynamic(
  () => import('@/components/workspace/workspace-rail').then((m) => m.WorkspaceRail),
  { ssr: false }
);

const DEFAULT_RAIL_WIDTH = 480;
const MIN_RAIL_WIDTH = 320;
const MAX_RAIL_WIDTH = 720;
const KEYBOARD_STEP_PX = 16;
const WIDTH_STORAGE_KEY = 'ks.chatSideRail.width.v1';

interface ChatSideRailsHostProps {
  locale: string;
  children: ReactNode;
  className?: string;
  /** The workspace rail (Studio assets) is open. */
  railOpen: boolean;
  onCloseRail: () => void;
}

function clampRailWidth(width: number, containerWidth: number): number {
  const maxForChat = Math.max(
    MIN_RAIL_WIDTH,
    Math.floor(containerWidth * 0.55)
  );
  const max = Math.min(MAX_RAIL_WIDTH, maxForChat);
  return Math.min(max, Math.max(MIN_RAIL_WIDTH, Math.round(width)));
}

function readStoredWidth(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(WIDTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredWidth(width: number): void {
  try {
    sessionStorage.setItem(WIDTH_STORAGE_KEY, String(width));
  } catch {
    // ignore
  }
}

/**
 * Clinic / Space chat column + optional right rail (the workspace rail).
 *
 * ❌ Former: the rail was the CV workspace or a job's details. ✅ KAZI-1564: both are gone.
 */
export function ChatSideRailsHost({
  locale,
  children,
  className,
  railOpen,
  onCloseRail,
}: ChatSideRailsHostProps) {
  const tHub = useTranslations('cv.railHub');
  const isDesktop = useIsDesktop();
  const embeddedInWorkspace = useEmbeddedInWorkspaceShell();
  const railPortal = useWorkspaceRailPortal();
  const portalHost = railPortal?.portalHost ?? null;
  const hostRef = useRef<HTMLDivElement>(null);
  const railWidthRef = useRef(DEFAULT_RAIL_WIDTH);
  const [railWidth, setRailWidthState] = useState(DEFAULT_RAIL_WIDTH);
  const [isResizing, setIsResizing] = useState(false);
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);

  const prevRailOpenRef = useRef(railOpen);
  // Publish only on open↔closed transitions to avoid Context Header flash.
  useEffect(() => {
    if (prevRailOpenRef.current === railOpen) return;
    prevRailOpenRef.current = railOpen;
    publishSessionNavChatSideRailOpen(railOpen);
  }, [railOpen]);

  const setRailWidth = useCallback((next: number, persist = false) => {
    const hostWidth = hostRef.current?.clientWidth ?? window.innerWidth;
    const clamped = clampRailWidth(next, hostWidth);
    railWidthRef.current = clamped;
    setRailWidthState(clamped);
    if (persist) writeStoredWidth(clamped);
  }, []);

  useEffect(() => {
    const stored = readStoredWidth();
    if (stored == null) return;
    setRailWidth(stored);
  }, [setRailWidth]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      setRailWidth(railWidthRef.current);
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, [setRailWidth]);

  useEffect(() => {
    if (!railOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRail();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [railOpen, onCloseRail]);

  useEffect(() => {
    if (!isResizing) return;
    const previousUserSelect = document.body.style.userSelect;
    const previousCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    return () => {
      document.body.style.userSelect = previousUserSelect;
      document.body.style.cursor = previousCursor;
    };
  }, [isResizing]);

  const applyWidthFromClientX = useCallback(
    (clientX: number) => {
      const drag = dragRef.current;
      if (!drag) return;
      const delta = drag.startX - clientX;
      setRailWidth(drag.startWidth + delta);
    },
    [setRailWidth]
  );

  const stopResize = useCallback(() => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setIsResizing(false);
    writeStoredWidth(railWidthRef.current);
  }, []);

  useEffect(() => {
    if (!isResizing) return;
    const onMove = (event: PointerEvent) => {
      applyWidthFromClientX(event.clientX);
    };
    const onUp = () => stopResize();
    const onBlur = () => stopResize();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [applyWidthFromClientX, isResizing, stopResize]);

  const onResizePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    dragRef.current = {
      startX: event.clientX,
      startWidth: railWidthRef.current,
    };
    setIsResizing(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onResizeKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const hostWidth = hostRef.current?.clientWidth ?? window.innerWidth;
    const max = Math.min(
      MAX_RAIL_WIDTH,
      Math.max(MIN_RAIL_WIDTH, Math.floor(hostWidth * 0.55))
    );
    let next: number | null = null;
    switch (event.key) {
      case 'ArrowLeft':
        next = railWidthRef.current + KEYBOARD_STEP_PX;
        break;
      case 'ArrowRight':
        next = railWidthRef.current - KEYBOARD_STEP_PX;
        break;
      case 'Home':
        next = MIN_RAIL_WIDTH;
        break;
      case 'End':
        next = max;
        break;
      default:
        return;
    }
    event.preventDefault();
    setRailWidth(next, true);
  };

  const railInner = railOpen ? <WorkspaceRail locale={locale} onClose={onCloseRail} /> : null;

  const railDesktopAside =
    railInner ? (
      <aside
        style={{ width: railWidth }}
        className={cn(
          'relative flex min-h-0 shrink-0 flex-col',
          embeddedInWorkspace
            ? cn(
                'h-full shrink-0',
                !isResizing &&
                  'animate-in fade-in slide-in-from-right-4 duration-200'
              )
            : 'hidden border-l border-gray-200/80 bg-white md:flex',
          !embeddedInWorkspace &&
            !isResizing &&
            'animate-in fade-in slide-in-from-right-4 duration-200'
        )}
      >
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-valuenow={railWidth}
          aria-valuemin={MIN_RAIL_WIDTH}
          aria-valuemax={MAX_RAIL_WIDTH}
          aria-label={tHub('resizeRail')}
          onPointerDown={onResizePointerDown}
          onKeyDown={onResizeKeyDown}
          className={cn(
            'absolute inset-y-0 left-0 z-10 w-1.5 -translate-x-1/2 cursor-col-resize touch-none',
            'bg-gray-200/70 hover:bg-primary/35',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
            isResizing && 'bg-primary/40'
          )}
        />
        {railInner}
      </aside>
    ) : null;

  const railDesktop =
    !railDesktopAside
      ? null
      : embeddedInWorkspace && portalHost
        ? createPortal(railDesktopAside, portalHost)
        : railDesktopAside;

  return (
    <div
      ref={hostRef}
      className={cn('relative flex min-h-0 flex-1', className)}
    >
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {children}
      </div>

      {isDesktop ? railDesktop : null}

      {!isDesktop && railInner ? (
        <div
          className={cn(
            'absolute inset-0 z-30 flex flex-col bg-white',
            'animate-in fade-in slide-in-from-right duration-200'
          )}
        >
          {railInner}
        </div>
      ) : null}
    </div>
  );
}
