'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';

import { BackLink } from '@/components/navigation/back-link';
import { useScenesHome } from '@/components/scenes/use-scenes-home';
import { useAuthReady } from '@/hooks/use-auth-ready';
import {
  SCENARIO_CODE_CUSTOM_LIMIT,
  SCENARIO_CODE_CUSTOM_OFF,
  getScenarioCustomScenes,
  postScenarioCustomCard,
  postScenarioCustomDraft,
} from '@/lib/scenario/api';
import { labelSep } from '@/lib/scenario/label';
import { isScenarioLocale, sceneCardHref, scenesHref } from '@/lib/scenario/routes';
import { RADIO_PAGE } from '@/lib/radio/theme';
import { cn } from '@/lib/utils';
import type { ScenarioCustomDraft, ScenarioCustomScenes, ScenarioLevel } from '@/types/scenario';

/** The longest the user's own words may be when the catalog does not send `situation_max` (Custom scenes, step 2). */
export const CUSTOM_SITUATION_MAX = 120;

type Note = 'limit' | 'failed' | 'unavailable' | null;

const TOGGLE =
  'min-h-11 rounded-lg border px-3 py-2 text-left text-sm text-radio-text hover:bg-radio-surface-raised ' +
  'aria-pressed:border-radio-text aria-pressed:bg-radio-surface-raised border-radio-muted';
const PRIMARY =
  'inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-radio-accent-start ' +
  'to-radio-accent-end px-5 py-2 text-sm font-medium text-radio-on-accent ring-2 ring-radio-ring hover:opacity-90 disabled:opacity-50';
const OUTLINED =
  'inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-radio-muted px-5 py-2 text-sm ' +
  'text-radio-text hover:bg-radio-surface-raised disabled:opacity-50';

/**
 * Making a scene (KAZI-1582; kazispace-ui scenario-english.md 0.11, Custom scenes): where, what and at which level,
 * then the tasks to tick. Each step is shown after the one before; the scene is ready at once and its task card
 * takes this screen's place in the back stack.
 *
 * Everything on the draft is written by AI from what the user chose or typed; the screen says so once.
 */
export function SceneCustom({ locale }: { locale: string }) {
  const t = useTranslations('scenes');
  const tNav = useTranslations('nav');
  const tStates = useTranslations('states');
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const { ready, authenticated } = useAuthReady();
  const offered = isScenarioLocale(locale);
  const { home, access, reload } = useScenesHome(offered && ready && authenticated);

  const [catalog, setCatalog] = useState<ScenarioCustomScenes | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const [scene, setScene] = useState<string | null>(null);
  const [situation, setSituation] = useState('');
  const [level, setLevel] = useState<ScenarioLevel>('a2');
  const [draft, setDraft] = useState<ScenarioCustomDraft | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState<'draft' | 'card' | null>(null);
  const [note, setNote] = useState<Note>(null);
  /** What `states.retry` asks for again after `unavailable`. */
  const [failedAt, setFailedAt] = useState<'draft' | 'card' | null>(null);

  const open = access === 'shown' && Boolean(home?.custom?.enabled);
  // Off, not open to this user, or custom scenes are not open: back to the list (it reads `home` again).
  const leave = !offered || (access !== null && access !== 'error' && !open);
  useEffect(() => {
    if (leave) routerRef.current.replace(scenesHref(locale));
  }, [leave, locale]);

  const loadCatalog = async () => {
    setCatalogError(false);
    const res = await getScenarioCustomScenes();
    if (res.success && res.data) setCatalog(res.data);
    else setCatalogError(true);
  };
  useEffect(() => {
    if (open && !catalog) void loadCatalog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const chosen = catalog?.scenes.find((s) => s.key === scene) ?? null;
  const text = situation.trim();
  const noneLeft = (home?.custom?.drafts_left_today ?? 0) <= 0;

  /** Changing step 1 or 2 removes step 3 until a new draft is asked for. */
  const change = (fn: () => void) => {
    fn();
    setDraft(null);
    setPicked([]);
    setNote(null);
  };

  const answer = (status: number | undefined, code: string | undefined) => {
    if (status === 403 && code === SCENARIO_CODE_CUSTOM_OFF) {
      reload();
      routerRef.current.replace(scenesHref(locale));
    } else if (status === 409 && code === SCENARIO_CODE_CUSTOM_LIMIT) setNote('limit');
    else if (status === 503 || status === undefined || status === 0) setNote('unavailable');
    else setNote('failed');
  };

  const askDraft = async () => {
    if (busy || !scene || !text) return;
    setBusy('draft');
    setNote(null);
    const res = await postScenarioCustomDraft({ scene, situation: text, level });
    setBusy(null);
    setFailedAt('draft');
    if (res.success && res.data) {
      setDraft(res.data);
      setPicked([]);
      reload(); // one draft fewer today
      return;
    }
    answer(res.status, res.errorCode);
  };

  const make = async () => {
    if (busy || !draft) return;
    setBusy('card');
    setNote(null);
    const res = await postScenarioCustomCard(draft.draft_id, [...picked].sort((a, b) => a - b));
    setBusy(null);
    setFailedAt('card');
    if (res.success && res.data) {
      reload();
      routerRef.current.replace(sceneCardHref(locale, res.data.card.key));
      return;
    }
    // The draft is gone or was already used: step 3 goes.
    if (res.status === 409) {
      setDraft(null);
      setPicked([]);
      setNote('failed');
      return;
    }
    answer(res.status, res.errorCode);
  };

  const canMake = draft ? picked.length >= draft.pick_min && picked.length <= draft.pick_max : false;
  const noteText = note === 'limit' ? t('custom.limit') : note === 'failed' ? t('custom.failed') : note === 'unavailable' ? t('unavailable') : null;

  return (
    <div className={cn('flex h-full flex-col', RADIO_PAGE)} data-testid="scene-custom">
      <header className="bg-radio-bar">
        <div className="mx-auto w-full max-w-content px-4">
          <BackLink href={scenesHref(locale)} label={tNav('scenes')} tone="scenes" />
        </div>
      </header>
      <div className="mx-auto w-full max-w-content flex-1 space-y-6 overflow-y-auto px-4 pb-8 pt-2">
        {/* KAZI-1744 (0.15): the same line as on the scene list's card, under the title. */}
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-radio-text">{t('custom.open')}</h1>
          <p data-testid="scene-custom-pitch" className="text-sm text-radio-secondary">{t('custom.pitch')}</p>
        </div>
        {leave ? null : !open || (!catalog && !catalogError) ? (
          <div aria-busy="true" data-testid="scene-custom-loading" className="space-y-3">
            <div className="h-24 animate-pulse rounded-xl bg-radio-surface" />
            <div className="h-24 animate-pulse rounded-xl bg-radio-surface" />
          </div>
        ) : !catalog ? (
          <div data-testid="scene-custom-error" className="flex items-center gap-3 text-sm text-radio-secondary">
            <span>{t('unavailable')}</span>
            <button type="button" onClick={() => void loadCatalog()} className="min-h-11 rounded-lg border border-radio-muted px-3 text-sm text-radio-text hover:bg-radio-surface-raised">
              {tStates('retry')}
            </button>
          </div>
        ) : (
          <>
            {/* Step 1: where. */}
            <section aria-labelledby="scene-custom-where" className="space-y-3">
              <h2 id="scene-custom-where" className="text-sm font-semibold text-radio-text">
                {t('custom.where')}
              </h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="scene-custom-scenes">
                {catalog.scenes.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    aria-pressed={scene === s.key}
                    disabled={busy !== null}
                    onClick={() =>
                      change(() => {
                        setScene(s.key);
                        setSituation('');
                      })
                    }
                    data-testid="scene-custom-scene"
                    className={TOGGLE}
                  >
                    <span className="block font-medium">{s.title_zh}</span>
                    <span lang="en" className="block text-xs text-radio-secondary">
                      {s.title_en}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Step 2: what, and the level. */}
            {chosen ? (
              <section aria-labelledby="scene-custom-what" className="space-y-3" data-testid="scene-custom-step2">
                <h2 id="scene-custom-what" className="text-sm font-semibold text-radio-text">
                  {t('custom.what')}
                </h2>
                <div className="flex flex-wrap gap-2">
                  {chosen.situations.map((s) => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={situation === s}
                      disabled={busy !== null}
                      onClick={() => change(() => setSituation(s))}
                      data-testid="scene-custom-situation"
                      className={TOGGLE}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <label className="block space-y-1 text-sm text-radio-secondary">
                  <span>{t('custom.own')}</span>
                  <input
                    type="text"
                    value={situation}
                    maxLength={catalog.situation_max ?? CUSTOM_SITUATION_MAX}
                    disabled={busy !== null}
                    onChange={(e) => change(() => setSituation(e.target.value))}
                    data-testid="scene-custom-own"
                    className="block min-h-11 w-full rounded-lg border border-radio-muted bg-radio-surface px-3 text-sm text-radio-text outline-none focus-visible:ring-2 focus-visible:ring-radio-ring"
                  />
                </label>
                <div className="space-y-2">
                  <p id="scene-custom-level" className="text-sm font-semibold text-radio-text">
                    {t('custom.level')}
                  </p>
                  <div className="flex gap-2" role="group" aria-labelledby="scene-custom-level">
                    {catalog.levels.map((l) => (
                      <button
                        key={l}
                        type="button"
                        aria-pressed={level === l}
                        disabled={busy !== null}
                        onClick={() => change(() => setLevel(l))}
                        data-testid="scene-custom-level-option"
                        className={TOGGLE}
                      >
                        {t(`cardLevel.${l}`)}
                      </button>
                    ))}
                  </div>
                </div>
                {!draft ? (
                  <>
                    <button type="button" disabled={!text || busy !== null || noneLeft} onClick={() => void askDraft()} data-testid="scene-custom-draft" className={PRIMARY}>
                      {busy === 'draft' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                      {busy === 'draft' ? t('custom.drafting') : t('custom.draft')}
                    </button>
                    {noneLeft && !noteText ? (
                      <p className="text-xs text-radio-secondary" data-testid="scene-custom-none-left">
                        {t('custom.limit')}
                      </p>
                    ) : null}
                  </>
                ) : null}
              </section>
            ) : null}

            {/* Step 3: the draft, and the tasks to tick. */}
            {draft ? (
              <section aria-labelledby="scene-custom-pick" className="space-y-3" data-testid="scene-custom-step3">
                <div>
                  <p className="text-base font-semibold text-radio-text">{draft.title_zh}</p>
                  <p lang="en" className="text-sm text-radio-secondary">
                    {draft.title_en}
                  </p>
                </div>
                <dl className="space-y-2 rounded-xl bg-radio-surface p-4 text-sm">
                  {draft.learner_role ? (
                  <div>
                    <dt className="inline text-radio-muted">
                      {t('card.you')}
                      {labelSep(locale)}
                    </dt>
                    <dd lang="en" className="inline text-radio-text">
                      {draft.learner_role}
                    </dd>
                  </div>
                  ) : null}
                  {draft.role_name ? (
                  <div>
                    <dt className="inline text-radio-muted">
                      {t('card.them')}
                      {labelSep(locale)}
                    </dt>
                    <dd lang="en" className="inline text-radio-text">
                      {draft.role_name}
                    </dd>
                  </div>
                  ) : null}
                </dl>
                <h2 id="scene-custom-pick" className="text-sm font-semibold text-radio-text">
                  {t('custom.pick')}
                </h2>
                <ul className="space-y-2">
                  {draft.tasks.map((task) => (
                    <li key={task.n}>
                      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-radio-surface px-4 py-3 text-sm text-radio-text">
                        <input
                          type="checkbox"
                          checked={picked.includes(task.n)}
                          disabled={busy !== null}
                          onChange={(e) => setPicked((p) => (e.target.checked ? [...p, task.n] : p.filter((n) => n !== task.n)))}
                          data-testid="scene-custom-task"
                          className="h-4 w-4 shrink-0"
                        />
                        <span>{task.text}</span>
                      </label>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-radio-muted" data-testid="scene-custom-ai-note">
                  {t('custom.aiNote')}
                </p>
                <button type="button" disabled={!canMake || busy !== null} onClick={() => void make()} data-testid="scene-custom-make" className={PRIMARY}>
                  {busy === 'card' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                  {t('custom.make')}
                </button>
                <button type="button" disabled={busy !== null || noneLeft} onClick={() => void askDraft()} data-testid="scene-custom-again" className={OUTLINED}>
                  {busy === 'draft' ? t('custom.drafting') : t('custom.again')}
                </button>
              </section>
            ) : null}

            {noteText ? (
              <>
                <p role="alert" className="text-sm text-radio-secondary" data-testid="scene-custom-note" data-note={note ?? undefined}>
                  {noteText}
                </p>
                {note === 'unavailable' && failedAt ? (
                  <button
                    type="button"
                    data-testid="scene-custom-retry"
                    disabled={busy !== null}
                    onClick={() => void (failedAt === 'card' ? make() : askDraft())}
                    className="min-h-11 rounded-lg border border-radio-muted px-3 text-sm text-radio-text hover:bg-radio-surface-raised"
                  >
                    {tStates('retry')}
                  </button>
                ) : null}
              </>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
