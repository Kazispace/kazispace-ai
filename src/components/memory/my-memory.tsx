'use client';

/**
 * My memory (KAZI-1792; kazispace-ui my-memory.md, D82 / D83): what KaziSpace remembers about the user, in three
 * sections (0.3, KAZI-1800): Your English and What you've practised (read-only, `memory-sections.tsx`), then About
 * you: the facts, which the user can correct, delete or restore, and one switch that stops anything new from being
 * remembered.
 *
 * - The switch saves at once (`PUT …/settings`); if saving fails it goes back, with a toast. Off deletes none of
 *   the items here.
 * - In use (`status=active`) under the switch; paused (`status=archived`) folded into one row below it, with its
 *   count, collapsed when the screen opens (my-memory.md 0.4: no Remembered / Faded tabs). Both read their first
 *   page when the screen opens, then "Show more" while there is a `next_cursor`. Items are grouped by category.
 * - Correct replaces the row with the answer (its id is new). Delete removes it. Restore reads both tabs again:
 *   a restore can make another item fade, or merge with one already remembered.
 * - KAZI-1387 (my-memory.md 0.7): a second switch, Live Room remembering the last session, drawn only when the
 *   settings answer has `live_room_remember_last`. It saves alone (`PUT {live_room_remember_last}`); `409 feature_off`
 *   or an answer without the key removes it with no toast; any other failure puts it back with a toast. Off deletes
 *   the remembered session (an item of category `recent`), so both lists are read again. It stays usable while the
 *   first switch is off: turning it off is how the user deletes, and the first switch deletes nothing.
 * - `404 memory_not_found` on an action: the row goes, no error. A plain `404` anywhere: the memory service is not
 *   available, so About you alone says so in place, with Try again; the other two sections are unaffected.
 *
 * The item text is the user's own words: shown, never logged.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, Loader2 } from 'lucide-react';

import { BackLink } from '@/components/navigation/back-link';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { LIST_GROUP, STATIC_ROW } from '@/components/messages/list-group';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useDialogFocusTrap } from '@/hooks/use-dialog-focus-trap';
import {
  FEATURE_OFF,
  MEMORY_ATTRIBUTES,
  correctMemory,
  deleteMemory,
  getMemorySettings,
  groupByCategory,
  isMemoryGone,
  isMemoryOff,
  listMemory,
  putLiveRoomRemember,
  putMemorySettings,
  restoreMemory,
} from '@/lib/memory/api';
import { Footprint, SECTION_HEADING, YourEnglish, useAbilityForMemory } from '@/components/memory/memory-sections';
import { liveCopyNamespace } from '@/lib/radio/live-copy';
import { useChinaSite } from '@/lib/china-site';
import { useUIStore } from '@/lib/store';
import { topLevelHref } from '@/lib/top-level-nav';
import { cn } from '@/lib/utils';
import type { ApiResponse } from '@/types';
import type { MemoryEntry, MemorySettings } from '@/types/memory';

type Tab = 'active' | 'archived';
export const CORRECTION_MAX = 300;

interface TabState {
  load: 'idle' | 'loading' | 'ready' | 'error';
  items: MemoryEntry[];
  cursor: string | null;
  more: boolean;
}
const EMPTY: TabState = { load: 'idle', items: [], cursor: null, more: false };

/** The Live Room switch's value from a settings answer; `null` ⇒ not offered here, draw no switch (my-memory.md 0.7). */
function rememberOf(data: MemorySettings | undefined): boolean | null {
  const v = data?.live_room_remember_last;
  return typeof v === 'boolean' ? v : null;
}

export function MyMemory({ locale }: { locale: string }) {
  const t = useTranslations('mine.memory');
  const tNav = useTranslations('nav');
  const tCommon = useTranslations('common');
  // D71: on the China site (and while the site is not known yet) Live Room's copy is Buddy Dialogue's.
  const tLive = useTranslations(`${liveCopyNamespace(useChinaSite())}.remember`);
  const { ready, authenticated } = useAuthReady();
  const ability = useAbilityForMemory(ready && authenticated);
  const showToast = useUIStore((s) => s.showToast);
  const meHref = topLevelHref(locale, 'me');

  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [settingsLoad, setSettingsLoad] = useState<'loading' | 'ready' | 'error'>('loading');
  const [savingSwitch, setSavingSwitch] = useState(false);
  /** KAZI-1387: the Live Room switch; `null` while it is not offered (or not read yet), so nothing is drawn. */
  const [remember, setRemember] = useState<boolean | null>(null);
  const [savingRemember, setSavingRemember] = useState(false);
  /** my-memory.md 0.4: the paused list is one collapsed row; collapsed when the screen opens. */
  const [pausedOpen, setPausedOpen] = useState(false);
  const [tabs, setTabs] = useState<Record<Tab, TabState>>({ active: EMPTY, archived: EMPTY });
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [correcting, setCorrecting] = useState<MemoryEntry | null>(null);
  const [draft, setDraft] = useState('');
  const [deleting, setDeleting] = useState<MemoryEntry | null>(null);
  /** A plain 404 from any call: memory cannot be reached for this user right now (see `offGuard`). */
  const [unavailable, setUnavailable] = useState(false);
  /** The copy for a failed "Show more", kept out of `readPage`'s dependencies so a new `t` never re-reads. */
  const correctDialogRef = useRef<HTMLDivElement>(null);
  const correctInputRef = useRef<HTMLTextAreaElement>(null);
  // #424 review 🟢: the Correct dialog keeps focus like ConfirmDialog — into the field on open, Escape closes,
  // Tab stays inside, focus returns to the row's Correct button on close.
  useDialogFocusTrap({
    open: correcting != null,
    onClose: () => setCorrecting(null),
    dialogRef: correctDialogRef,
    initialFocusRef: correctInputRef,
  });
  const loadFailedRef = useRef('');
  loadFailedRef.current = t('loadFailed');

  /**
   * A plain 404 (`isMemoryOff`): memory cannot be reached for this user. The screen says so in place, with Try
   * again and the back link; it never leaves on its own (KAZI-1792 follow-up: leaving sent the user back to Me with
   * no word of why, and a 404 that was not "memory off" — `apiRequest` folds several into one code — looked
   * exactly like a broken row).
   */
  const offGuard = useCallback((res: ApiResponse<unknown>) => {
    if (!isMemoryOff(res)) return false;
    setUnavailable(true);
    return true;
  }, []);

  const readSettings = useCallback(async () => {
    setSettingsLoad('loading');
    const res = await getMemorySettings();
    if (offGuard(res)) return;
    if (res.success && res.data && typeof res.data.memory_enabled === 'boolean') {
      setEnabled(res.data.memory_enabled);
      setRemember(rememberOf(res.data));
      setSettingsLoad('ready');
    } else {
      setSettingsLoad('error');
    }
  }, [offGuard]);

  const readPage = useCallback(
    async (which: Tab, cursor: string | null) => {
      setTabs((cur) => ({
        ...cur,
        // A re-read of a list already shown (after Restore) keeps its items until the answer arrives, so the paused
        // row and the button just pressed stay put (my-memory.md 0.4). Only a first read shows loading.
        [which]: cursor ? { ...cur[which], more: true } : cur[which].load === 'ready' ? cur[which] : { ...EMPTY, load: 'loading' },
      }));
      const res = await listMemory(which, cursor);
      if (offGuard(res)) return;
      setTabs((cur) => {
        if (!(res.success && res.data && Array.isArray(res.data.items))) {
          return { ...cur, [which]: cursor ? { ...cur[which], more: false } : { ...EMPTY, load: 'error' } };
        }
        const items = cursor ? [...cur[which].items, ...res.data.items] : res.data.items;
        return { ...cur, [which]: { load: 'ready', items, cursor: res.data.next_cursor ?? null, more: false } };
      });
      if (!res.success && cursor) showToast(loadFailedRef.current, 'error');
    },
    [offGuard, showToast]
  );

  const signedIn = ready && authenticated;
  const readAll = useCallback(() => {
    setUnavailable(false);
    void readSettings();
    void readPage('active', null);
    void readPage('archived', null);
  }, [readSettings, readPage]);
  useEffect(() => {
    if (signedIn) readAll();
  }, [signedIn, readAll]);
  const retryAll = () => {
    setTabs({ active: EMPTY, archived: EMPTY });
    setPausedOpen(false);
    readAll();
  };

  const flip = async () => {
    if (enabled == null || savingSwitch) return;
    const on = !enabled;
    setSavingSwitch(true);
    setEnabled(on);
    const res = await putMemorySettings(on);
    if (!offGuard(res)) {
      if (res.success && res.data && typeof res.data.memory_enabled === 'boolean') {
        setEnabled(res.data.memory_enabled);
        setRemember(rememberOf(res.data));
      } else {
        setEnabled(!on);
        showToast(t('actionFailed'), 'error');
      }
    }
    setSavingSwitch(false);
  };

  /** my-memory.md 0.7, Remember my last live session. Sent alone; never together with `memory_enabled`. */
  const flipRemember = async () => {
    if (remember == null || savingRemember) return;
    const on = !remember;
    setSavingRemember(true);
    setRemember(on);
    const res = await putLiveRoomRemember(on);
    if (!offGuard(res)) {
      if (res.success && res.data && typeof res.data.memory_enabled === 'boolean') {
        setEnabled(res.data.memory_enabled);
        const now = rememberOf(res.data); // no key ⇒ the server stopped offering it: the switch goes
        setRemember(now);
        // Off deleted the remembered session (category `recent`) on the server: its row must go too.
        if (now === false) await Promise.all([readPage('active', null), readPage('archived', null)]);
      } else if (!res.success && res.status === 409 && res.errorCode === FEATURE_OFF) {
        setRemember(null); // not offered here (any more): nothing changed, no toast
      } else {
        setRemember(!on);
        showToast(t('actionFailed'), 'error');
      }
    }
    setSavingRemember(false);
  };

  const mark = (id: string, on: boolean) =>
    setBusy((cur) => {
      const next = new Set(cur);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const dropRow = (which: Tab, id: string) =>
    setTabs((cur) => ({ ...cur, [which]: { ...cur[which], items: cur[which].items.filter((i) => i.id !== id) } }));

  /** Shared ending of an action: gone ⇒ drop the row silently; off ⇒ leave; any other failure ⇒ toast. */
  const failed = (which: Tab, id: string, res: ApiResponse<unknown>) => {
    if (offGuard(res)) return;
    if (isMemoryGone(res)) dropRow(which, id);
    else showToast(t('actionFailed'), 'error');
  };

  const saveCorrection = async () => {
    const item = correcting;
    const text = draft.trim();
    if (!item || !text || text === item.text || text.length > CORRECTION_MAX) return;
    setCorrecting(null);
    mark(item.id, true);
    const res = await correctMemory(item.id, text);
    if (res.success && res.data) {
      const fresh = res.data;
      setTabs((cur) => ({
        ...cur,
        active: { ...cur.active, items: cur.active.items.map((i) => (i.id === item.id ? fresh : i)) },
      }));
    } else {
      failed('active', item.id, res);
    }
    mark(item.id, false);
  };

  const confirmDelete = async () => {
    const item = deleting;
    if (!item) return;
    setDeleting(null);
    const which: Tab = item.status === 'archived' ? 'archived' : 'active';
    mark(item.id, true);
    const res = await deleteMemory(item.id);
    if (res.success) {
      dropRow(which, item.id);
      showToast(t('deleted'));
    } else {
      failed(which, item.id, res);
    }
    mark(item.id, false);
  };

  const restore = async (item: MemoryEntry) => {
    mark(item.id, true);
    const res = await restoreMemory(item.id);
    mark(item.id, false);
    if (res.success) {
      await Promise.all([readPage('active', null), readPage('archived', null)]);
    } else {
      failed('archived', item.id, res);
    }
  };

  const renderList = (which: Tab) => (
    <>
              {groupByCategory(tabs[which].items).map((group) => (
                <section key={group.category} className="mb-4" data-testid={`my-memory-group-${group.category}`}>
                  <h2 className="mb-2 text-sm font-medium text-workspace-secondary">{t(`category.${group.category}`)}</h2>
                  <ul className={LIST_GROUP}>
                    {group.items.map((item) => (
                      <li key={item.id} className={cn(STATIC_ROW, 'justify-between gap-3')} data-testid="my-memory-item">
                        <span className="min-w-0">
                          <span className="block break-words text-base text-workspace-text">{item.text}</span>
                          {MEMORY_ATTRIBUTES.has(item.attribute) ? (
                            <span className="mt-0.5 block text-xs text-workspace-secondary" data-testid="my-memory-attribute">
                              {t(`attribute.${item.attribute}`)}
                            </span>
                          ) : null}
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          {busy.has(item.id) ? <Loader2 className="h-4 w-4 animate-spin text-workspace-secondary" aria-hidden /> : null}
                          {which === 'active' ? (
                            <RowAction
                              label={t('correct')}
                              disabled={busy.has(item.id)}
                              onClick={() => {
                                setDraft(item.text);
                                setCorrecting(item);
                              }}
                              testId="my-memory-correct"
                            />
                          ) : (
                            <RowAction label={t('restore')} disabled={busy.has(item.id)} onClick={() => void restore(item)} testId="my-memory-restore" />
                          )}
                          <RowAction
                            label={t('delete')}
                            disabled={busy.has(item.id)}
                            onClick={() => setDeleting(item)}
                            testId="my-memory-delete"
                            destructive
                          />
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              {tabs[which].cursor ? (
                <button
                  type="button"
                  disabled={tabs[which].more}
                  onClick={() => void readPage(which, tabs[which].cursor)}
                  data-testid="my-memory-show-more"
                  className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary hover:underline disabled:opacity-60"
                >
                  {tabs[which].more ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                  {t('showMore')}
                </button>
              ) : null}
    </>
  );

  const draftText = draft.trim();
  const canSave = !!correcting && !!draftText && draftText !== correcting.text && draftText.length <= CORRECTION_MAX;

  return (
    <div className="h-full overflow-y-auto bg-workspace-bg" data-testid="my-memory">
      <div className="mx-auto max-w-content px-4 pt-2">
        <BackLink href={meHref} label={tNav('me')} />
      </div>
      <div className="mx-auto max-w-content px-4 pb-6 pt-2">
        <h1 className="text-xl font-semibold text-workspace-text">{t('title')}</h1>
        <p className="mt-1 text-sm text-workspace-secondary">{t('intro')}</p>

        <YourEnglish locale={locale} ability={ability} />
        <Footprint locale={locale} ability={ability} />

        <section className="mt-6" aria-labelledby="my-memory-about-heading" data-testid="my-memory-about">
        <h2 id="my-memory-about-heading" className={SECTION_HEADING}>
          {t('about.title')}
        </h2>
        {unavailable ? (
          <div className="mt-3">
            <ErrorLine label={t('about.unavailable')} retry={tCommon('tryAgain')} onRetry={retryAll} testId="my-memory-unavailable" />
          </div>
        ) : (
        <>
        <div className="mt-3">
          {settingsLoad === 'error' ? (
            <ErrorLine label={t('loadFailed')} retry={tCommon('tryAgain')} onRetry={() => void readSettings()} testId="my-memory-switch-error" />
          ) : (
            <ul className={LIST_GROUP}>
              <li className={cn(STATIC_ROW, 'justify-between gap-4')}>
                <span className="min-w-0">
                  <span className="block text-base text-workspace-text">{t('switch')}</span>
                  <span id="my-memory-switch-hint" className="mt-0.5 block text-xs text-workspace-secondary">
                    {enabled === false ? t('switchOffHint') : t('switchOnHint')}
                  </span>
                </span>
                <SwitchButton
                  checked={enabled === true}
                  label={t('switch')}
                  describedBy="my-memory-switch-hint"
                  disabled={enabled == null || savingSwitch}
                  onClick={() => void flip()}
                  testId="my-memory-switch"
                />
              </li>
              {remember != null ? (
                <li className={cn(STATIC_ROW, 'justify-between gap-4')} data-testid="my-memory-remember-row">
                  <span className="min-w-0">
                    <span className="block text-base text-workspace-text">{tLive('switch')}</span>
                    <span id="my-memory-remember-hint" className="mt-0.5 block text-xs text-workspace-secondary">
                      {tLive('hint')}
                    </span>
                    {enabled === false ? (
                      <span className="mt-0.5 block text-xs text-workspace-secondary" data-testid="my-memory-remember-needs-main">
                        {t('rememberNeedsMain')}
                      </span>
                    ) : null}
                  </span>
                  <SwitchButton
                    checked={remember}
                    label={tLive('switch')}
                    describedBy="my-memory-remember-hint"
                    disabled={savingRemember}
                    onClick={() => void flipRemember()}
                    testId="my-memory-remember-switch"
                  />
                </li>
              ) : null}
            </ul>
          )}
        </div>

        <div className="mt-4" data-testid="my-memory-panel-active">
          {tabs.active.load === 'error' ? (
            <ErrorLine label={t('loadFailed')} retry={tCommon('tryAgain')} onRetry={() => void readPage('active', null)} testId="my-memory-list-error" />
          ) : tabs.active.load !== 'ready' ? (
            <div aria-busy="true" data-testid="my-memory-loading" className="space-y-3">
              <div className="h-14 animate-pulse rounded-xl bg-workspace-hover" />
              <div className="h-14 animate-pulse rounded-xl bg-workspace-hover" />
            </div>
          ) : tabs.active.items.length === 0 ? (
            <p className="py-6 text-center text-sm text-workspace-secondary" data-testid="my-memory-empty">
              {t('empty.active')}
            </p>
          ) : (
            renderList('active')
          )}
        </div>

        {/* my-memory.md 0.4: paused items, one collapsed row; not shown while loading, empty or failed. */}
        {tabs.archived.load === 'ready' && tabs.archived.items.length > 0 ? (
          <div className="mt-4" data-testid="my-memory-paused">
            <button
              type="button"
              aria-expanded={pausedOpen}
              aria-controls="my-memory-paused-list"
              onClick={() => setPausedOpen((v) => !v)}
              data-testid="my-memory-paused-row"
              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl bg-workspace-hover px-4 py-3 text-left text-sm text-workspace-text"
            >
              <span>
                {t('paused.row', {
                  count: tabs.archived.cursor ? `${tabs.archived.items.length}+` : String(tabs.archived.items.length),
                })}
              </span>
              <ChevronDown className={cn('h-4 w-4 shrink-0 text-workspace-secondary transition-transform', pausedOpen && 'rotate-180')} aria-hidden />
            </button>
            {pausedOpen ? (
              <div id="my-memory-paused-list" className="mt-3" data-testid="my-memory-panel-archived">
                <p className="mb-3 text-xs text-workspace-secondary" data-testid="my-memory-paused-hint">
                  {t('paused.hint')}
                </p>
                {renderList('archived')}
              </div>
            ) : null}
          </div>
        ) : null}
        </>
        )}
        </section>
      </div>

      {correcting ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-4 sm:items-center" onClick={() => setCorrecting(null)}>
          <div
            ref={correctDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="my-memory-correct-title"
            data-testid="my-memory-correct-dialog"
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p id="my-memory-correct-title" className="font-medium text-workspace-text">
              {t('correctTitle')}
            </p>
            <textarea
              ref={correctInputRef}
              value={draft}
              maxLength={CORRECTION_MAX}
              onChange={(e) => setDraft(e.target.value)}
              aria-describedby="my-memory-correct-hint"
              data-testid="my-memory-correct-input"
              rows={3}
              className="mt-3 w-full rounded-lg border border-gray-300 p-2 text-sm text-workspace-text focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
            <p id="my-memory-correct-hint" className="mt-1 text-xs text-workspace-secondary">
              {t('correctHint')}
            </p>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setCorrecting(null)} className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm">
                {tCommon('cancel')}
              </button>
              <button
                type="button"
                disabled={!canSave}
                onClick={() => void saveCorrection()}
                data-testid="my-memory-correct-save"
                className="flex-1 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {t('save')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={deleting != null}
        title={t('delete')}
        description={t('deleteConfirm')}
        confirmLabel={t('delete')}
        cancelLabel={tCommon('cancel')}
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}

function SwitchButton({
  checked,
  label,
  describedBy,
  disabled,
  onClick,
  testId,
}: {
  checked: boolean;
  label: string;
  describedBy: string;
  disabled: boolean;
  onClick: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={onClick}
      data-testid={testId}
      className="flex h-11 w-12 shrink-0 items-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
    >
      <span
        className={cn(
          'relative inline-flex h-7 w-12 items-center rounded-full transition-colors',
          checked ? 'bg-primary' : 'bg-workspace-placeholder'
        )}
      >
        <span
          className={cn(
            'inline-block h-5 w-5 rounded-full bg-white shadow transition-transform',
            checked ? 'translate-x-6' : 'translate-x-1'
          )}
        />
      </span>
    </button>
  );
}

function RowAction({
  label,
  onClick,
  disabled,
  testId,
  destructive,
}: {
  label: string;
  onClick: () => void;
  disabled: boolean;
  testId: string;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      className={cn(
        'min-h-11 rounded-lg px-2 text-sm font-medium hover:underline disabled:opacity-50',
        destructive ? 'text-red-600' : 'text-primary'
      )}
    >
      {label}
    </button>
  );
}

function ErrorLine({ label, retry, onRetry, testId }: { label: string; retry: string; onRetry: () => void; testId: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 py-2" data-testid={testId}>
      <span className="text-sm text-workspace-text">{label}</span>
      <button type="button" onClick={onRetry} className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">
        {retry}
      </button>
    </div>
  );
}
