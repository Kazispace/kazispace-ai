'use client';

/**
 * Me · WeChat Mini Program (KAZI-1816; kazispace-ui Me 0.9, "WeChat Mini Program code"): on the web, on
 * www.kazispace.cn only, for a signed-in user. A tap opens a centred dialog with the Mini Program code, a scan line
 * and a search line (for a phone, where the user cannot scan their own screen). It calls no API and stores nothing.
 * Until the browser has said which site this is (`useChinaSite()` is null), the row is not shown.
 */
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { ChevronRight, QrCode, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useDialogFocusTrap } from '@/hooks/use-dialog-focus-trap';
import { useChinaSite } from '@/lib/china-site';

/** The code, as kazispace-ui assets/wechat/wechat-miniprogram-code.png; also the homepage's (homepage-site.ts). */
export const WECHAT_MINI_PROGRAM_CODE = '/home/wechat-miniprogram-code.png';

export function WechatMiniRow({ authenticated }: { authenticated: boolean }) {
  const chinaSite = useChinaSite();
  const [open, setOpen] = useState(false);
  if (!authenticated || chinaSite !== true) return null;
  return (
    <>
      <button type="button" className="block w-full text-left" onClick={() => setOpen(true)} data-testid="me-wechat-mini-row">
        <Card className="cursor-pointer transition-colors hover:border-primary">
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <WechatMiniLabel />
            <ChevronRight className="h-4 w-4 shrink-0 text-workspace-secondary" />
          </CardContent>
        </Card>
      </button>
      <WechatMiniDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function WechatMiniLabel() {
  const t = useTranslations('mine.wechatMini');
  return (
    <div className="flex min-w-0 items-center gap-3">
      <QrCode className="h-5 w-5 text-workspace-secondary" />
      <span className="font-medium">{t('row')}</span>
    </div>
  );
}

export function WechatMiniDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations('mine.wechatMini');
  const tCommon = useTranslations('common');
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useDialogFocusTrap({ open, onClose, dialogRef, initialFocusRef: closeRef });

  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" role="presentation">
      <button type="button" className="absolute inset-0" aria-label={tCommon('close')} onClick={onClose} tabIndex={-1} />
      <div
        ref={dialogRef}
        className="relative flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl bg-white p-6 text-center shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wechat-mini-title"
        data-testid="me-wechat-mini-dialog"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 text-workspace-muted hover:text-workspace-text"
          aria-label={tCommon('close')}
        >
          <X className="h-5 w-5" />
        </button>
        <h2 id="wechat-mini-title" className="px-8 text-lg font-semibold text-workspace-text">
          {t('title')}
        </h2>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={WECHAT_MINI_PROGRAM_CODE} alt={t('title')} width={200} height={200} className="h-[200px] w-[200px]" />
        <p className="text-sm font-medium text-workspace-text">{t('scan')}</p>
        <p className="text-sm text-workspace-secondary">{t('search')}</p>
        <Button ref={closeRef} variant="ghost" onClick={onClose} className="mt-2 w-full sm:w-auto">
          {tCommon('close')}
        </Button>
      </div>
    </div>,
    document.body
  );
}
