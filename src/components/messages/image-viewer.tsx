'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';

/** A picture, full screen. Escape, the close button, or a tap outside the image closes it. */
export function ImageViewer({ url, label, onClose, testId = 'feedback-image' }: { url: string; label: string; onClose: () => void; testId?: string }) {
  // The app's existing word for closing an overlay.
  const tPaywall = useTranslations('paywall');
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      data-testid={`${testId}-viewer`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <button
        ref={button}
        type="button"
        onClick={onClose}
        aria-label={tPaywall('close')}
        data-testid={`${testId}-close`}
        className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white"
      >
        <X className="h-5 w-5" aria-hidden />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed address, not an asset */}
      <img src={url} alt="" onClick={(event) => event.stopPropagation()} className="max-h-full max-w-full object-contain" />
    </div>
  );
}
