'use client';

import { useCallback, useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { useRouter, usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { WorkspaceAssetPreviewPanel } from '@/components/workspace/workspace-asset-preview-panel';
import { WorkspaceAssetRailHub } from '@/components/workspace/workspace-asset-rail-hub';
import { WorkspaceSideRailHub } from '@/components/workspace/workspace-side-rail-hub';
import { useWorkspaceAssetPreview } from '@/hooks/use-workspace-assets';
import { isWorkspaceAssetRailV2Enabled } from '@/lib/workspace-assets-constants';
import { openAgentSessionTarget } from '@/lib/session-nav';
import { cn } from '@/lib/utils';
import type { WorkspaceAsset } from '@/types/workspace-asset';

interface WorkspaceRailProps {
  locale: string;
  onClose: () => void;
  className?: string;
}

/**
 * Right-rail workspace hub beside Clinic / Space chat: the user's Studio assets, and a
 * read-only preview of one of them.
 *
 * ❌ Former (CvWorkspaceRail): the hub could drill down into the CV builder (edit, export,
 * switch template). ✅ KAZI-1564: CVs are no longer offered; the rail keeps the hub and the
 * read-only asset preview only.
 */
export function WorkspaceRail({ locale, onClose, className }: WorkspaceRailProps) {
  // KAZI-1577: the preview header's copy is kazispace-ui `nav.backTo` and `studio.preview.close` (Studio 0.6.2).
  // ❌ Former: `cv.railHub.backToHub` and `cv.closeRail` ("Close CV workspace").
  const tNav = useTranslations('nav');
  const tPreview = useTranslations('studio.preview');
  const router = useRouter();
  const pathname = usePathname();

  const assetRailV2 = isWorkspaceAssetRailV2Enabled();

  const [previewAsset, setPreviewAsset] = useState<WorkspaceAsset | null>(null);
  const previewQuery = useWorkspaceAssetPreview(previewAsset, previewAsset !== null);

  const backToHub = useCallback(() => setPreviewAsset(null), []);

  const handleHubNavigate = useCallback(
    (path: string) => {
      onClose();
      router.push(path);
    },
    [onClose, router]
  );

  const openAgentSession = useCallback(
    (agentId: string, sessionId: string) => {
      onClose();
      openAgentSessionTarget(router, pathname, locale, agentId, sessionId);
    },
    [locale, onClose, pathname, router]
  );

  return (
    <div className={cn('flex h-full min-h-0 flex-col bg-white', className)}>
      {previewAsset ? (
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200/80 px-4 py-3">
          <div className="flex min-w-0 items-start gap-2">
            <button
              type="button"
              onClick={backToHub}
              className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-workspace-secondary hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              aria-label={tNav('backTo', { destination: tNav('studio') })}
            >
              <ArrowLeft className="h-5 w-5" aria-hidden />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-workspace-text">
                {previewAsset.display_name}
              </p>
              {previewAsset.subtitle ? (
                <p className="truncate text-xs text-workspace-muted">{previewAsset.subtitle}</p>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-workspace-secondary hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            aria-label={tPreview('close')}
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </header>
      ) : null}
      <div className="min-h-0 flex-1">
        {previewAsset ? (
          <WorkspaceAssetPreviewPanel
            asset={previewAsset}
            content={previewQuery.data ?? undefined}
            isLoading={previewAsset.mime_type === 'text/markdown' && previewQuery.isLoading}
            error={previewQuery.error instanceof Error ? previewQuery.error.message : null}
            className="h-full"
          />
        ) : assetRailV2 ? (
          <WorkspaceAssetRailHub
            locale={locale}
            showCloseButton
            onClose={onClose}
            onOpenAsset={setPreviewAsset}
            onNavigate={handleHubNavigate}
          />
        ) : (
          <WorkspaceSideRailHub
            locale={locale}
            showCloseButton
            onClose={onClose}
            onOpenAgentSession={openAgentSession}
            onNavigate={handleHubNavigate}
          />
        )}
      </div>
    </div>
  );
}
