'use client';

import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { ImagePlus, Loader2, X } from 'lucide-react';

import { FEEDBACK_SCREENSHOTS_MAX, FEEDBACK_SCREENSHOT_TYPES } from '@/lib/messages/api';
import type { Screenshot, ScreenshotList } from '@/lib/messages/screenshots';

/**
 * A row of screenshot thumbnails with an add button while there are fewer than four (messages.md, Writing
 * feedback). A thumbnail shows progress while it uploads; one that fails shows Try again on the thumbnail and
 * does not hold up the others. Each has a remove button.
 */
export function ScreenshotStrip({
  shots,
  list,
  disabled = false,
  onRefused,
  labels,
}: {
  shots: readonly Screenshot[];
  list: ScreenshotList;
  disabled?: boolean;
  /** A file was of another type, over the size, or over the count: the app refused it before uploading. */
  onRefused: () => void;
  /** The words for adding and removing, where these are not screenshots (a post's pictures). */
  labels?: { add: string; remove: string };
}) {
  const t = useTranslations('messages');
  const tStates = useTranslations('states');
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="screenshot-strip">
      {shots.map((shot) => (
        <div
          key={shot.key}
          data-testid="screenshot"
          data-state={shot.state}
          aria-busy={shot.state === 'uploading'}
          className="relative h-16 w-16 overflow-hidden rounded-lg border border-workspace-border bg-workspace-hover"
        >
          {shot.preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local preview of the user's own file
            <img src={shot.preview} alt="" className="h-full w-full object-cover" />
          ) : null}
          {shot.state === 'uploading' ? (
            <span className="absolute inset-0 flex items-center justify-center bg-black/30">
              <Loader2 className="h-5 w-5 animate-spin text-white" aria-hidden />
            </span>
          ) : shot.state === 'failed' ? (
            <button
              type="button"
              onClick={() => list.retry(shot.key)}
              disabled={disabled}
              data-testid="screenshot-retry"
              className="absolute inset-0 flex items-center justify-center bg-black/50 px-1 text-center text-[11px] font-medium leading-tight text-white"
            >
              {tStates('retry')}
            </button>
          ) : null}
          <button
            type="button"
            aria-label={labels?.remove ?? t('feedback.form.removeScreenshot')}
            onClick={() => list.remove(shot.key)}
            disabled={disabled}
            data-testid="screenshot-remove"
            className="absolute right-0 top-0 flex h-6 w-6 items-center justify-center rounded-bl-lg bg-black/60 text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      ))}
      {shots.length < FEEDBACK_SCREENSHOTS_MAX ? (
        <>
          <button
            type="button"
            aria-label={labels?.add ?? t('feedback.form.addScreenshot')}
            title={labels?.add ?? t('feedback.form.addScreenshot')}
            onClick={() => input.current?.click()}
            disabled={disabled}
            data-testid="screenshot-add"
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-dashed border-workspace-border text-workspace-secondary hover:bg-workspace-hover disabled:opacity-60"
          >
            <ImagePlus className="h-5 w-5" aria-hidden />
          </button>
          <input
            ref={input}
            type="file"
            accept={FEEDBACK_SCREENSHOT_TYPES.join(',')}
            multiple
            hidden
            data-testid="screenshot-input"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = '';
              if (files.length && !list.add(files)) onRefused();
            }}
          />
        </>
      ) : null}
    </div>
  );
}
