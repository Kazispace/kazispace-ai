'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ChevronDown } from 'lucide-react';

import { radioOffered as radioOfferedOn, useChinaSite } from '@/lib/china-site';
import {
  listeningTabHref,
  listeningTabsFor,
  readListeningBand,
  readListeningTab,
  writeListeningBand,
  writeListeningTab,
  type ListeningPracticeTab,
  type ListeningTab,
} from '@/lib/fun-listening/routes';
import { radioHomeHref } from '@/lib/radio/routes';
import { RADIO_ACCENT, RADIO_PAGE } from '@/lib/radio/theme';
import { subscriptionHref } from '@/lib/top-level-nav';
import { cn } from '@/lib/utils';
import { FUN_LISTENING_BANDS, type FunListeningBand } from '@/types/fun-listening';
import { useListeningHome, type ListeningHomeState } from '@/components/listening/use-listening-home';

/**
 * Listening (KAZI-1737; kazispace-ui D72, D73, easy-listening.md "Listening's screen"): one header, the
 * title `listening.title` with the row of tabs under it, on every Listening tab, in Radio's dark look. The
 * row is For you · All · Radio · History on the international site and For you · All · History on the
 * China site. The Radio tab is the personal radio's home (`/radio`), unchanged inside.
 *
 * `tab` is null when Listening is opened from the tab bar, the rail or `/listening`: the screen then picks
 * the tab (Row of tabs): the one used last, For you the first time, and on the international site Radio while
 * Easy Listening is switched off (`GET home` answers `404`), without changing the remembered tab. While that
 * is not known yet the row has no tab selected and the content shows loading blocks, so For you is never
 * drawn and then replaced by Radio.
 */
export function ListeningScreen({
  locale,
  tab,
  children,
}: {
  locale: string;
  tab: ListeningTab | null;
  /** The tab's content; for the practice tabs it is drawn only while Easy Listening is open to the user. */
  children?: (ctx: { home: ListeningHomeState; band: FunListeningBand | null }) => ReactNode;
}) {
  const router = useRouter();
  const chinaSite = useChinaSite();
  const radioOffered = radioOfferedOn(chinaSite);
  const home = useListeningHome(locale);
  const [band, setBand] = useState<FunListeningBand | null>(null);

  // The level: the one the user picked on this device, else the home's `default_band` (Header).
  useEffect(() => {
    setBand(readListeningBand() ?? home.home?.default_band ?? null);
  }, [home.home?.default_band]);

  // A tab opened by its address is remembered; the Radio tab only where it exists, and only once `GET home`
  // has answered that Easy Listening is not switched off: while it is off, Listening opens Radio anyway, and
  // remembering Radio then would keep the user off For you after launch ("The international exception").
  useEffect(() => {
    if (!tab) return;
    if (tab === 'radio' && (chinaSite !== false || home.access === null || home.off)) return;
    writeListeningTab(tab);
  }, [tab, chinaSite, home.access, home.off]);

  // Opened without a tab: choose one (Row of tabs).
  useEffect(() => {
    if (tab !== null || chinaSite === null) return;
    const remembered = readListeningTab();
    const usable = remembered === 'radio' && !radioOffered ? null : remembered;
    if (usable === 'radio') {
      router.replace(radioHomeHref(locale));
      return;
    }
    const practice: ListeningPracticeTab = (usable as ListeningPracticeTab | null) ?? 'recommended';
    if (radioOffered) {
      if (home.access === null) return; // wait for `GET home`
      // Only a `404` opens Radio; a failure counts as `200`, not `404`.
      if (home.off) {
        router.replace(radioHomeHref(locale));
        return;
      }
    }
    router.replace(listeningTabHref(locale, practice));
  }, [tab, chinaSite, radioOffered, home.access, home.off, locale, router]);

  const practiceTab = tab !== null && tab !== 'radio';
  const chooseBand = (next: FunListeningBand) => {
    writeListeningBand(next);
    setBand(next);
  };

  return (
    <div className={cn('flex h-full flex-col', RADIO_PAGE)} data-testid="listening-screen">
      <ListeningHeader
        band={practiceTab && home.access === 'open' ? band : null}
        onBand={chooseBand}
      />
      <ListeningTabRow locale={locale} tabs={listeningTabsFor(radioOffered)} current={tab} />
      <div className="min-h-0 flex-1 overflow-y-auto" data-testid="listening-content">
        {practiceTab && home.access === 'open' && home.home?.age_gate_message ? (
          <p className="mx-auto w-full max-w-content px-4 pt-3 text-sm text-radio-secondary" data-testid="listening-age-gate">
            {home.home.age_gate_message}
          </p>
        ) : null}
        <div
          role={tab ? 'tabpanel' : undefined}
          id={tab ? `listening-panel-${tab}` : undefined}
          aria-labelledby={tab ? `listening-tab-${tab}` : undefined}
          className="mx-auto w-full max-w-content"
        >
          {tab === null ? (
            <LoadingBlocks />
          ) : tab === 'radio' ? (
            children?.({ home, band })
          ) : (
            <PracticeTabContent locale={locale} home={home}>
              {children?.({ home, band })}
            </PracticeTabContent>
          )}
        </div>
      </div>
    </div>
  );
}

function ListeningHeader({ band, onBand }: { band: FunListeningBand | null; onBand: (band: FunListeningBand) => void }) {
  const t = useTranslations('listening');
  return (
    <header className="shrink-0 bg-radio-bar" data-testid="listening-header">
      <div className="mx-auto flex w-full max-w-content items-center justify-between gap-3 px-4 pb-3 pt-6">
        <h1 className="text-xl font-semibold text-radio-text">{t('title')}</h1>
        {band ? <LevelSwitch band={band} onBand={onBand} /> : null}
      </div>
    </header>
  );
}

/**
 * The level switch (Header): the current level as a button that opens a single-choice list of the four,
 * written as is in every language. Kept on the device; it is not the radio's level.
 */
export function LevelSwitch({ band, onBand }: { band: FunListeningBand; onBand: (band: FunListeningBand) => void }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    const onDoc = (event: MouseEvent) => {
      if (!listRef.current?.contains(event.target as Node) && !buttonRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const pick = (next: FunListeningBand) => {
    onBand(next);
    setOpen(false);
    buttonRef.current?.focus();
  };
  const onListKey = (event: KeyboardEvent<HTMLUListElement>) => {
    const items = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(at + step + items.length) % items.length]?.focus();
    }
  };

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        data-testid="listening-level-switch"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-radio-muted px-3 text-sm font-medium text-radio-text"
      >
        {band}
        <ChevronDown className="h-4 w-4" aria-hidden />
      </button>
      {open ? (
        <ul
          ref={listRef}
          role="listbox"
          aria-label={band}
          onKeyDown={onListKey}
          data-testid="listening-level-list"
          className="absolute right-0 z-20 mt-1 w-28 rounded-lg bg-radio-surface p-1 shadow-lg rtl:left-0 rtl:right-auto"
        >
          {FUN_LISTENING_BANDS.map((b) => (
            <li
              key={b}
              role="option"
              aria-selected={b === band}
              tabIndex={-1}
              data-testid={`listening-level-${b}`}
              onClick={() => pick(b)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  pick(b);
                }
              }}
              className={cn(
                'flex min-h-11 cursor-pointer items-center rounded-md px-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-radio-ring',
                b === band ? 'bg-radio-surface-raised font-semibold text-radio-text' : 'text-radio-secondary'
              )}
            >
              {b}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * The row of tabs (Row of tabs; Accessibility): a tab list in the look of Exam's switch, staying under the
 * header while the content scrolls. Each tab has its own address, so choosing one navigates; nothing is lost,
 * since a practice is its own page. No tab is selected while Listening is still choosing one.
 */
function ListeningTabRow({ locale, tabs, current }: { locale: string; tabs: readonly ListeningTab[]; current: ListeningTab | null }) {
  const t = useTranslations('listening');
  const router = useRouter();
  const refs = useRef<Partial<Record<ListeningTab, HTMLButtonElement | null>>>({});
  const hrefOf = (tab: ListeningTab) => (tab === 'radio' ? radioHomeHref(locale) : listeningTabHref(locale, tab));
  const go = (tab: ListeningTab) => {
    if (tab === current) return;
    router.push(hrefOf(tab));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const at = current ? tabs.indexOf(current) : 0;
    const to =
      event.key === 'ArrowRight'
        ? tabs[(at + 1) % tabs.length]
        : event.key === 'ArrowLeft'
          ? tabs[(at + tabs.length - 1) % tabs.length]
          : event.key === 'Home'
            ? tabs[0]
            : event.key === 'End'
              ? tabs[tabs.length - 1]
              : null;
    if (!to) return;
    event.preventDefault();
    refs.current[to]?.focus();
    go(to);
  };

  return (
    <div className="shrink-0 bg-gradient-to-r from-radio-bg-top to-radio-bg-bottom py-2 rtl:bg-gradient-to-l" data-testid="listening-tab-row">
      <div className="mx-auto w-full max-w-content px-4">
        <div role="tablist" aria-label={t('title')} className="flex w-full rounded-full bg-radio-surface p-1">
          {tabs.map((tab, i) => {
            const selected = tab === current;
            return (
              <button
                key={tab}
                ref={(el) => {
                  refs.current[tab] = el;
                }}
                type="button"
                role="tab"
                id={`listening-tab-${tab}`}
                aria-selected={selected}
                aria-controls={selected ? `listening-panel-${tab}` : undefined}
                tabIndex={selected || (current === null && i === 0) ? 0 : -1}
                data-testid={`listening-tab-${tab}`}
                onClick={() => go(tab)}
                onKeyDown={onKeyDown}
                className={cn(
                  'flex min-h-11 min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-full px-1 text-sm transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-radio-ring',
                  selected
                    ? 'bg-gradient-to-r from-radio-accent-start to-radio-accent-end font-semibold text-radio-on-accent shadow-sm rtl:bg-gradient-to-l'
                    : 'font-medium text-radio-secondary hover:text-radio-text'
                )}
              >
                {t(`tab.${tab}`)}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Skeleton blocks in `color.radio.surface` (Look: Loading). */
export function LoadingBlocks() {
  return (
    <div aria-busy="true" data-testid="listening-loading" className="flex flex-col gap-3 px-4 py-4">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-20 animate-pulse rounded-xl bg-radio-surface" />
      ))}
    </div>
  );
}

/**
 * What a practice tab shows by `GET home` (Who sees it). The header and the row of tabs always show; only
 * this part changes.
 */
function PracticeTabContent({ locale, home, children }: { locale: string; home: ListeningHomeState; children: ReactNode }) {
  const t = useTranslations('listening');
  const tStudio = useTranslations('studio');
  if (home.access === null) return <LoadingBlocks />;
  if (home.access === 'off') {
    return (
      <p className="px-4 py-6 text-sm text-radio-muted" data-testid="listening-coming-soon">
        {tStudio('comingSoon')}
      </p>
    );
  }
  if (home.access === 'plan') {
    return (
      <section data-testid="listening-plan-required" className="flex flex-col items-start gap-3 px-4 py-6">
        <p className="text-sm text-radio-secondary">{t('planRequired.body')}</p>
        <Link
          href={subscriptionHref(locale, { fromListening: true })}
          data-testid="listening-plan-required-action"
          className={cn('inline-flex h-11 items-center justify-center rounded-lg px-4 text-sm font-medium hover:opacity-90', RADIO_ACCENT)}
        >
          {t('planRequired.action')}
        </Link>
      </section>
    );
  }
  if (home.access === 'age') {
    return (
      <p className="px-4 py-6 text-sm text-radio-secondary" data-testid="listening-age-required">
        {home.message}
      </p>
    );
  }
  if (home.access === 'error') return <RegionError testId="listening-error" onRetry={home.retry} />;
  return <>{children}</>;
}

/** States' one-region error: inline in the content area, with `states.retry`. */
export function RegionError({ testId, onRetry }: { testId: string; onRetry: () => void }) {
  const tStates = useTranslations('states');
  return (
    <div data-testid={testId} className="flex flex-col items-start gap-2 px-4 py-6">
      <button
        type="button"
        onClick={onRetry}
        className="min-h-11 rounded-lg border border-radio-muted px-3 text-sm text-radio-text"
      >
        {tStates('retry')}
      </button>
    </div>
  );
}
