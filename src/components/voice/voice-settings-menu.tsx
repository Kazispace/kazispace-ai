'use client';

/**
 * KAZI-1715 — the small arrow next to every mic. Opens the shared mic settings:
 * Language (Auto or one of a list; not on the China site, and not where nothing is transcribed) and
 * Hold to record (on / off). One setting for every mic, remembered on this device.
 */
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';

import {
  ASR_LANGUAGES,
  ASR_LANGUAGE_NAMES,
  languageChoiceAvailable,
  setVoiceSettings,
  useVoiceSettings,
  type VoiceLanguage,
} from '@/lib/voice/settings';
import { cn } from '@/lib/utils';

interface VoiceSettingsMenuProps {
  /** `false` where the recording is not transcribed (a message attachment): only Hold to record is offered. */
  transcribes?: boolean;
  /** Which way the menu opens. Mics sit at the bottom of the screen, so up by default. */
  placement?: 'up' | 'down';
  /** Which edge of the arrow the menu lines up with. */
  align?: 'start' | 'end';
  /** Dark surfaces (radio, Live, Scenes) want a light arrow. */
  tone?: 'default' | 'inverse';
  disabled?: boolean;
  className?: string;
}

export function VoiceSettingsMenu({
  transcribes = true,
  placement = 'up',
  align = 'start',
  tone = 'default',
  disabled,
  className,
}: VoiceSettingsMenuProps) {
  const t = useTranslations('voice');
  const settings = useVoiceSettings();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const showLanguage = transcribes && languageChoiceAvailable();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: Event) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      // mic-settings.md: Escape closes it and returns focus to the arrow.
      toggleRef.current?.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pickLanguage = (language: VoiceLanguage) => {
    setVoiceSettings({ language });
    setOpen(false);
  };

  return (
    <div ref={rootRef} className={cn('relative shrink-0', className)}>
      <button
        ref={toggleRef}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('settings')}
        title={t('settings')}
        data-testid="voice-settings-toggle"
        className={cn(
          'relative flex h-8 w-5 items-center justify-center rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-50',
          // mic-settings.md: a 44 × 44px tap area around the small arrow. It grows away from the microphone (4px into
          // the gap on its left, 20px to its right), so it never takes a press meant for the microphone button.
          "before:absolute before:-inset-y-1.5 before:-left-1 before:-right-5 before:content-['']",
          tone === 'inverse'
            ? 'text-white/80 hover:bg-white/10 hover:text-white'
            : 'text-workspace-text hover:bg-workspace-hover'
        )}
      >
        <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open ? (
        <div
          role="menu"
          aria-label={t('settings')}
          data-testid="voice-settings-menu"
          className={cn(
            'absolute z-50 w-60 rounded-xl border border-gray-200 bg-white py-1.5 text-sm text-workspace-text shadow-lg',
            placement === 'up' ? 'bottom-full mb-1' : 'top-full mt-1',
            align === 'start' ? 'left-0' : 'right-0'
          )}
        >
          {showLanguage ? (
            <>
              <p className="px-3 pb-1 pt-1 text-xs font-medium text-workspace-muted">{t('language')}</p>
              {(['auto', ...ASR_LANGUAGES] as VoiceLanguage[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  role="menuitemradio"
                  aria-checked={settings.language === code}
                  data-testid={`voice-language-${code}`}
                  onClick={() => pickLanguage(code)}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-gray-50"
                >
                  <span>{code === 'auto' ? t('languageAuto') : ASR_LANGUAGE_NAMES[code]}</span>
                  {settings.language === code ? <Check className="h-4 w-4 text-primary" aria-hidden /> : null}
                </button>
              ))}
              <div className="my-1.5 border-t border-gray-100" />
            </>
          ) : null}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={settings.holdToRecord}
            data-testid="voice-hold-to-record"
            onClick={() => setVoiceSettings({ holdToRecord: !settings.holdToRecord })}
            className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left hover:bg-gray-50"
          >
            <span className="min-w-0">
              <span className="block">{t('holdToRecord')}</span>
              <span className="block text-xs text-workspace-muted">
                {settings.holdToRecord ? t('holdToRecordOn') : t('holdToRecordOff')}
              </span>
            </span>
            <span
              aria-hidden
              className={cn(
                'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                settings.holdToRecord ? 'bg-primary' : 'bg-gray-300'
              )}
            >
              <span
                className={cn(
                  'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform',
                  settings.holdToRecord ? 'translate-x-4' : 'translate-x-0.5'
                )}
              />
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
