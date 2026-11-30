'use client';

import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useDialogFocusTrap } from '@/hooks/use-dialog-focus-trap';
import { cn } from '@/lib/utils';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  /** Use destructive styling for the confirm button. */
  destructive?: boolean;
  /**
   * `radio`: on Radio's dark look (KAZI-1538, kazispace-ui D52): the dialog on `radio.surface`, both buttons
   * outlined, no red (Scenario English — Look). The words say what the action does.
   */
  tone?: 'default' | 'radio';
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Both buttons on the radio tone (kazispace-ui #334 R1): the ghost variant brings `hover:text-accent-foreground`
 * (near-black, 1.62:1 on radio.surface-raised) and a white `ring-offset-background`; each is replaced here.
 */
const RADIO_BUTTON =
  'border border-radio-muted text-radio-text hover:bg-radio-surface-raised hover:text-radio-text ' +
  'ring-offset-radio-surface focus-visible:ring-radio-ring';

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = false,
  tone = 'default',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  useDialogFocusTrap({
    open,
    onClose: onCancel,
    dialogRef,
    initialFocusRef: cancelButtonRef,
  });

  if (!open) return null;
  // Portal to <body>: callers mount this inside scrollable/overflow-hidden
  // panels (e.g. a mobile session-nav drawer), which would otherwise become
  // this dialog's `fixed`-position containing block and risk clipping the
  // overlay instead of covering the full viewport.
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/40 p-4"
      role="presentation"
    >
      <button
        type="button"
        className="absolute inset-0"
        aria-label={cancelLabel}
        onClick={onCancel}
      />
      <div
        ref={dialogRef}
        className={cn('relative w-full max-w-md rounded-2xl p-6 shadow-xl', tone === 'radio' ? 'bg-radio-surface' : 'bg-white')}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-description"
      >
        <button
          type="button"
          onClick={onCancel}
          className={cn('absolute right-4 top-4', tone === 'radio' ? 'text-radio-muted hover:text-radio-text' : 'text-workspace-muted hover:text-workspace-text')}
          aria-label={cancelLabel}
        >
          <X className="h-5 w-5" />
        </button>
        <h2
          id="confirm-dialog-title"
          className={cn('pr-8 text-lg font-semibold', tone === 'radio' ? 'text-radio-text' : 'text-workspace-text')}
        >
          {title}
        </h2>
        <p
          id="confirm-dialog-description"
          className={cn('mt-2 text-sm leading-relaxed', tone === 'radio' ? 'text-radio-secondary' : 'text-workspace-secondary')}
        >
          {description}
        </p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            ref={cancelButtonRef}
            variant="ghost"
            onClick={onCancel}
            className={cn(tone === 'radio' && RADIO_BUTTON)}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'radio' ? 'ghost' : destructive ? 'destructive' : 'default'}
            onClick={onConfirm}
            className={cn(
              tone === 'radio'
                ? cn(RADIO_BUTTON, 'font-semibold')
                : destructive && 'bg-red-500 hover:bg-red-600'
            )}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
