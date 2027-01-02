'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowLeft, Loader2 } from 'lucide-react';

import { MarkdownContent } from '@/components/clinic/markdown-content';
import { FirstResultCard } from '@/components/exam/first-result-card';
import { TodayPracticeCard } from '@/components/exam/today-practice-card';
import { EtFormBlock } from '@/components/english/envelope/et-form-block';
import { Button } from '@/components/ui/button';
import { fetchChatHistory } from '@/lib/api-client';
import { parseEtForm, type EtForm, type EtFormSubmit } from '@/lib/english-tutor/form';
import {
  createAgainSet,
  createFocusSet,
  listFormSets,
  loadExamCatalog,
  type ExamCatalogRead,
  type FormSetSummary,
} from '@/lib/exam-form/api';
import {
  FORM_TEMPLATE_ID,
  againSet,
  canSendFirstTurn,
  clearCurrentSet,
  diagnosticTurn,
  focusTurn,
  pointName,
  groupExams,
  isAnswerForm,
  presetTurn,
  redatedName,
  formResultLabel,
  scoreTone,
  problemTypesFor,
  shownExams,
  readCurrentSet,
  setName,
  writeCurrentSet,
  type CurrentSet,
  type FormPoint,
  type FormResult,
  type ProblemType,
} from '@/lib/exam-form/model';
import { createSpace, deleteSpace, getSpace, sendSpaceTurn } from '@/lib/spaces-api';
import {
  mapSpaceHistoryMessages,
  resolveSpaceTurnAssistantMeta,
  resolveSpaceTurnReply,
} from '@/lib/spaces/turn';
import type { SpaceSummary } from '@/types/spaces';
import { cn } from '@/lib/utils';

/** One tutor reply as the form shows it: short text and, if any, its form (no user bubbles, no composer). */
interface FormTurn {
  key: string;
  text: string;
  form: EtForm | null;
}

type View =
  | { kind: 'home' }
  | { kind: 'practice'; current: CurrentSet }
  | { kind: 'history'; set: SpaceSummary };

function turnFromResponse(data: unknown, key: string): FormTurn {
  const meta = resolveSpaceTurnAssistantMeta(data) as Record<string, unknown> | undefined;
  return { key, text: resolveSpaceTurnReply(data), form: parseEtForm(meta ?? null) };
}

async function loadTurns(spaceId: string, locale: string): Promise<FormTurn[] | null> {
  const space = await getSpace(spaceId);
  if (!space.success || !space.data?.master_session_id) return null;
  const history = await fetchChatHistory(space.data.master_session_id, { limit: 200, fields: 'full' });
  if (!history.success || !history.data) return null;
  const rows = Array.isArray(history.data) ? history.data : history.data.messages ?? [];
  return mapSpaceHistoryMessages(rows as unknown[], locale)
    .filter((m) => m.role === 'assistant')
    .map((m, i) => ({
      key: `${m.id}-${i}`,
      text: m.content,
      form: parseEtForm((m as { assistantMeta?: Record<string, unknown> }).assistantMeta ?? null),
    }));
}

/**
 * The set in progress, read from the server (#316 review): only one set is open at a time (Exam 0.7.2), so
 * it is the newest form set if that set's last tutor reply still holds an answer form. This device's own
 * record adds the exam and problem type when it is the same set; a set started here whose first (preset)
 * turn never got a reply is still open, since it can be sent again. `undefined`: the server could not be read.
 */
async function findOpenSet(
  sets: SpaceSummary[],
  saved: CurrentSet | null,
  locale: string,
): Promise<CurrentSet | null | undefined> {
  const newest = sets[0];
  if (!newest) return null;
  const own = saved && saved.spaceId === newest.id ? saved : null;
  const turns = await loadTurns(newest.id, locale);
  if (turns === null) return undefined;
  const last = turns[turns.length - 1];
  const open = last ? isAnswerForm(last.form?.kind) : canSendFirstTurn(own);
  if (!open) return null;
  return { ...(own ?? {}), spaceId: newest.id, name: newest.name };
}

/** The set's title: its exam and problem type when this device knows them, else the set's own name. */
function setTitle(
  current: CurrentSet,
  t: ReturnType<typeof useTranslations>,
  tFirst: ReturnType<typeof useTranslations>,
): string {
  if (current.diagnostic) return tFirst('title');
  if (current.exam && current.type) return `${t(`exams.${current.exam}`)} · ${t(`types.${current.type}`)}`;
  return current.name ?? '';
}

/**
 * Exam tab · Form mode (KAZI-1493; kazispace-ui Exam 0.7.2, D43–D45).
 *
 * Home: the user's own exams (`english_exams`, server order; Cambridge as one group), each with its
 * problem types; the set in progress (Continue / Drop this set) locks the list; past sets as history.
 * Practice: one `exam_form` space per set, started by ONE preset turn; the tutor's reply forms are the
 * steps; the set is finished once the reply to an answer no longer holds an answer form.
 */
export function ExamFormPanel({
  locale,
  firstSet = null,
  onPassport,
}: {
  locale: string;
  firstSet?: CurrentSet | null;
  /** KAZI-1841: the first result card's See my ability passport (switches Exam to Passport mode). */
  onPassport?: () => void;
}) {
  const t = useTranslations('exam.form');
  const [view, setView] = useState<View>(() =>
    firstSet ? { kind: 'practice', current: firstSet } : { kind: 'home' },
  );
  // KAZI-1841: the welcome's Start created the first set ⇒ open its Practice screen (Exam "First set").
  useEffect(() => {
    if (firstSet) setView({ kind: 'practice', current: firstSet });
  }, [firstSet]);

  if (view.kind === 'practice') {
    return (
      <PracticeView
        key={view.current.spaceId}
        locale={locale}
        current={view.current}
        onBack={() => setView({ kind: 'home' })}
        onOpenPractice={(current) => setView({ kind: 'practice', current })}
        onPassport={onPassport}
      />
    );
  }
  if (view.kind === 'history') {
    return <HistoryView locale={locale} set={view.set} onBack={() => setView({ kind: 'home' })} />;
  }
  return (
    <FormHome
      locale={locale}
      onOpenPractice={(current) => setView({ kind: 'practice', current })}
      onOpenHistory={(set) => setView({ kind: 'history', set })}
      t={t}
    />
  );
}

function FormHome({
  locale,
  onOpenPractice,
  onOpenHistory,
  t,
}: {
  locale: string;
  onOpenPractice: (current: CurrentSet) => void;
  onOpenHistory: (set: SpaceSummary) => void;
  t: ReturnType<typeof useTranslations>;
}) {
  const tCommon = useTranslations('common');
  const tFirst = useTranslations('exam.first.set');
  // `undefined` while loading; `failed` (after the one automatic retry) is not "no exam list" (KAZIOP-53).
  const [catalog, setCatalog] = useState<ExamCatalogRead | undefined>(undefined);
  const [sets, setSets] = useState<FormSetSummary[]>([]);
  const [current, setCurrent] = useState<CurrentSet | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const [list, formSets] = await Promise.all([loadExamCatalog(), listFormSets()]);
    const known = formSets ?? [];
    const saved = readCurrentSet();
    // The server decides which set is open (so it holds on every device); unreadable ⇒ this device's record.
    const open = formSets ? await findOpenSet(known, saved, locale) : undefined;
    const next = open === undefined ? saved : open;
    if (saved && next?.spaceId !== saved.spaceId) clearCurrentSet();
    else if (next) writeCurrentSet(next);
    setCatalog(list);
    setSets(known);
    setCurrent(next);
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load]);

  const start = async (exam: string, type: ProblemType) => {
    if (busy || current) return;
    setBusy(true);
    setError(null);
    const name = setName(t(`exams.${exam}`), t(`types.${type}`), locale);
    const created = await createSpace({ template_id: FORM_TEMPLATE_ID, name });
    setBusy(false);
    if (!created.success || !created.data?.id) {
      setError(t('startFailed'));
      return;
    }
    const next: CurrentSet = { spaceId: created.data.id, name, exam, type };
    writeCurrentSet(next);
    onOpenPractice(next);
  };

  const drop = async () => {
    if (!current || busy) return;
    setBusy(true);
    setError(null);
    const res = await deleteSpace(current.spaceId);
    setBusy(false);
    if (!res.success) {
      // Not dropped: the set is still open on the server, so the list stays locked.
      setError(t('dropFailed'));
      return;
    }
    clearCurrentSet();
    setCurrent(null);
    void load();
  };

  if (catalog === undefined) {
    return (
      <div className="flex justify-center py-10" data-testid="exam-form-loading">
        <Loader2 className="h-5 w-5 animate-spin text-workspace-muted" />
      </div>
    );
  }

  const history = sets.filter((s) => s.id !== current?.spaceId);
  // Exam 0.10: only an exam whose problem-type list from the server is empty is left out.
  const served = catalog.kind === 'list' ? catalog.catalog : null;
  const exams = served ? shownExams(served.exams, served.types) : null;
  const retryCatalog = () => {
    setCatalog(undefined);
    void load();
  };

  return (
    <div className="mx-auto w-full max-w-content space-y-6" data-testid="exam-form-home">
      {/* KAZI-1841 (Exam 0.33 "Today's practice"): on Level Sprint's home page, not while a set is in progress. */}
      {current ? null : (
        <TodayPracticeCard locale={locale} onStarted={onOpenPractice} className="rounded-xl border" />
      )}
      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      {current ? (
        <section
          data-testid="exam-form-in-progress"
          className="rounded-xl border border-primary/30 bg-white p-4 shadow-sm"
        >
          <p className="text-xs font-medium text-primary">{t('inProgress')}</p>
          <p className="mt-1 text-base font-semibold text-workspace-text" data-testid="exam-form-in-progress-title">
            {setTitle(current, t, tFirst)}
          </p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" onClick={() => onOpenPractice(current)} data-testid="exam-form-continue">
              {t('continue')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void drop()}
              data-testid="exam-form-drop"
            >
              {t('drop')}
            </Button>
          </div>
        </section>
      ) : null}

      {catalog.kind === 'failed' ? (
        // KAZIOP-53 (kazispace-ui Exam "States"): the read failed twice, so say so and offer Try again; telling the
        // user to name an exam in Chat would read as "you have no exams".
        <div
          role="alert"
          data-testid="exam-form-catalog-error"
          className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-4 text-sm text-workspace-secondary shadow-sm"
        >
          <span>{t('loadFailed')}</span>
          <Button size="sm" variant="outline" onClick={retryCatalog} data-testid="exam-form-catalog-retry">
            {tCommon('tryAgain')}
          </Button>
        </div>
      ) : !exams || exams.length === 0 ? (
        <p data-testid="exam-form-no-list" className="text-sm text-workspace-secondary">
          {t('noList')}
        </p>
      ) : (
        <section aria-label={t('examsHeading')} className="space-y-4">
          {current ? (
            <p className="text-xs text-workspace-muted" data-testid="exam-form-locked">
              {t('locked')}
            </p>
          ) : null}
          {groupExams(exams).map((group) => (
            <div key={group.id} className="rounded-xl bg-white p-4 shadow-sm" data-testid={`exam-form-group-${group.id}`}>
              {group.id === 'cambridge' ? (
                <div className="mb-2">
                  <h3 className="text-sm font-semibold text-workspace-text">{t('cambridge')}</h3>
                  <p className="text-[11px] text-workspace-muted">{t('cambridgeNote')}</p>
                </div>
              ) : null}
              {group.exams.map((exam) => (
                <div key={exam} className="mt-2 first:mt-0">
                  <h3 className={cn('font-semibold text-workspace-text', group.id === 'cambridge' ? 'text-xs' : 'text-sm')}>
                    {t(`exams.${exam}`)}
                  </h3>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {problemTypesFor(exam, served?.types).map((type) => (
                      <button
                        key={type}
                        type="button"
                        disabled={Boolean(current) || busy}
                        onClick={() => void start(exam, type)}
                        data-testid={`exam-form-start-${exam}-${type}`}
                        className="min-h-11 rounded-full border border-workspace-border px-4 text-sm text-workspace-text hover:bg-workspace-hover disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {t(`types.${type}`)}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}

      {history.length > 0 ? (
        <section aria-label={t('historyHeading')} data-testid="exam-form-history">
          {/* KAZI-1695 (kazispace-ui Exam 0.17.2, "Past sets" look): heading and set names in one dark blue, each row
              a light blue box; the correct count green or red against min(3, total), " / total" in the primary text
              colour; a writing or speaking score is not coloured. */}
          <h2 className="mb-2 text-sm font-semibold text-exam-history-text">{t('historyHeading')}</h2>
          <ul className="flex flex-col gap-2">
            {history.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => onOpenHistory(s)}
                  className="w-full rounded-xl bg-exam-history-row-bg px-4 py-3 text-left text-sm text-exam-history-text hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  data-testid="exam-form-history-row"
                >
                  <span className="flex items-center justify-between gap-3">
                    <span>{s.name}</span>
                    <HistoryScore result={s.form_result} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function HistoryScore({ result }: { result: FormResult | null }) {
  const label = formResultLabel(result);
  if (!result || !label) return null;
  const tone = scoreTone(result);
  if (result.kind !== 'score' || !tone) {
    return (
      <span className="shrink-0 tabular-nums text-workspace-text" data-testid="exam-form-history-score">
        {label}
      </span>
    );
  }
  return (
    <span className="shrink-0 tabular-nums text-workspace-text" data-testid="exam-form-history-score">
      <span
        data-testid="exam-form-history-correct"
        data-tone={tone}
        className={cn('font-semibold', tone === 'good' ? 'text-exam-score-good' : 'text-exam-score-low')}
      >
        {result.correct}
      </span>
      {` / ${result.total}`}
    </span>
  );
}

function TurnList({
  turns,
  activeKey,
  onSubmit,
  onCancel,
  onObjectiveProgress,
}: {
  turns: FormTurn[];
  activeKey: string | null;
  onSubmit?: (submit: EtFormSubmit) => Promise<boolean | void>;
  onCancel?: () => Promise<boolean | void>;
  onObjectiveProgress?: (answered: number, total: number) => void;
}) {
  return (
    <div className="space-y-4">
      {turns.map((turn) => (
        <div key={turn.key} className="rounded-xl bg-white p-4 shadow-sm" data-testid="exam-form-turn">
          {turn.text ? (
            <div className="text-sm text-workspace-text">
              <MarkdownContent content={turn.text} />
            </div>
          ) : null}
          {turn.form ? (
            <div className="mt-3">
              <EtFormBlock
                form={turn.form}
                active={turn.key === activeKey}
                onSubmit={turn.key === activeKey ? onSubmit : undefined}
                onCancel={turn.key === activeKey ? onCancel : undefined}
                onObjectiveProgress={turn.key === activeKey ? onObjectiveProgress : undefined}
              />
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function PracticeView({
  locale,
  current,
  onBack,
  onOpenPractice,
  onPassport,
}: {
  locale: string;
  current: CurrentSet;
  onBack: () => void;
  /** KAZI-1841: the result card started a set on the weak point. */
  onOpenPractice?: (current: CurrentSet) => void;
  onPassport?: () => void;
}) {
  const t = useTranslations('exam.form');
  const tFirst = useTranslations('exam.first.set');
  const [turns, setTurns] = useState<FormTurn[]>([]);
  const [progress, setProgress] = useState<{ answered: number; total: number } | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      setSending(true);
      // Continue: the set already has turns ⇒ show them. A new set: send the one preset turn (D45).
      const existing = await loadTurns(current.spaceId, locale);
      if (existing && existing.length > 0) {
        setTurns(existing);
        setSending(false);
        return;
      }
      if (!canSendFirstTurn(current)) {
        // Only a set started on this device can send its first turn; nothing else reaches here.
        setSending(false);
        setError(t('turnFailed'));
        return;
      }
      const first = current.diagnostic
        ? diagnosticTurn()
        : current.focus
          ? focusTurn(current.focus)
          : presetTurn(current.exam!, current.type!);
      const res = await sendSpaceTurn(current.spaceId, first);
      setSending(false);
      if (!res.success || !res.data) {
        setError(t('turnFailed'));
        return;
      }
      setTurns([turnFromResponse(res.data, 'preset')]);
    })();
  }, [current, locale, t]);

  const last = turns[turns.length - 1];
  const onProgress = useCallback((answered: number, total: number) => setProgress({ answered, total }), []);
  // The latest form stays usable after the set is marked (e.g. the writing revision editor).
  const activeKey = !sending && last?.form ? last.key : null;

  const submit = async (built: EtFormSubmit): Promise<boolean> => {
    if (!last) return false;
    const answered = isAnswerForm(last.form?.kind);
    setSending(true);
    setError(null);
    const res = await sendSpaceTurn(current.spaceId, { message: built.display, meta: built.meta });
    setSending(false);
    if (!res.success || !res.data) {
      setError(t('turnFailed'));
      return false;
    }
    const reply = turnFromResponse(res.data, `t${turns.length}`);
    setTurns((prev) => [...prev, { ...reply, key: `t${prev.length}` }]);
    // Decided from the reply, not the submit (#316 review): an answer form sent back (a draft too short to
    // mark) keeps the set open; a reply to an answer without one means it was marked ⇒ history, list unlocks.
    if (isAnswerForm(reply.form?.kind)) {
      writeCurrentSet(current);
      setDone(false);
    } else if (answered) {
      clearCurrentSet();
      setDone(true);
    }
    return true;
  };

  // KAZI-1841 (Exam "Result card · Practise this"): a new set on the weak point, one turn, charged as usual.
  const practiseWeak = async (weak: FormPoint): Promise<boolean> => {
    if (!weak.start || !onOpenPractice) return false;
    setError(null);
    const next = await createFocusSet(weak, setName(t(`exams.${weak.start.exam_type}`), pointName(weak, locale), locale));
    if (!next) {
      setError(t('startFailed'));
      return false;
    }
    onOpenPractice(next);
    return true;
  };

  // KAZI-1908 (Exam 0.34, "The set ends" · New set): another set started the way this one was — a new
  // `exam_form` space and its one preset turn (one charge, D45). Level Sprint has no box to type 「再来一组」 into,
  // and that sentence is never sent into this finished set's conversation (two sets in one conversation).
  const again = againSet(current);
  const [starting, setStarting] = useState(false);
  const startAgain = async () => {
    if (!again || !onOpenPractice || starting) return;
    setStarting(true);
    setError(null);
    const name = current.type
      ? setName(t(`exams.${current.exam}`), t(`types.${current.type}`), locale)
      : redatedName(current.name ?? t(`exams.${current.exam}`), locale);
    const next = await createAgainSet(current, name);
    setStarting(false);
    if (!next) {
      setError(t('startFailed'));
      return;
    }
    onOpenPractice(next);
  };

  // Cancel on the answer card (KAZI-1505, D46): the same as Drop this set on the home page.
  const cancel = async (): Promise<boolean> => {
    setError(null);
    const res = await deleteSpace(current.spaceId);
    if (!res.success) {
      setError(t('dropFailed'));
      return false;
    }
    clearCurrentSet();
    onBack();
    return true;
  };

  return (
    <div className="mx-auto w-full max-w-content space-y-4" data-testid="exam-form-practice">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="rounded-lg p-2 text-workspace-secondary hover:bg-workspace-hover"
          aria-label={t('backToList')}
          data-testid="exam-form-back"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <h2 className="text-sm font-semibold text-workspace-text">{setTitle(current, t, tFirst)}</h2>
      </div>
      {/* KAZI-1841 (Exam "First set"): above the card while it is unanswered — how many have an answer, and why finish. */}
      {current.diagnostic && !done && progress && progress.total > 0 && isAnswerForm(last?.form?.kind) ? (
        <div className="flex items-center justify-between gap-3 text-xs" data-testid="exam-first-set-progress">
          <span className="tabular-nums text-workspace-text">
            {tFirst('progress', { answered: progress.answered, total: progress.total })}
          </span>
          <span className="text-workspace-secondary">{tFirst('promise')}</span>
        </div>
      ) : null}
      {/* KAZI-1841 (Exam "Result card"): after the first set is marked, the card sits above the marking card. */}
      {current.diagnostic && done && turns.length > 1 ? (
        <>
          <TurnList turns={turns.slice(0, -1)} activeKey={null} />
          <FirstResultCard
            spaceId={current.spaceId}
            locale={locale}
            onPractise={practiseWeak}
            onPassport={onPassport}
          />
          <TurnList turns={turns.slice(-1)} activeKey={activeKey} onSubmit={submit} onCancel={cancel} />
        </>
      ) : (
        <TurnList
          turns={turns}
          activeKey={activeKey}
          onSubmit={submit}
          onCancel={cancel}
          onObjectiveProgress={current.diagnostic ? onProgress : undefined}
        />
      )}
      {sending ? (
        <div className="flex justify-center py-4">
          <Loader2 className="h-5 w-5 animate-spin text-workspace-muted" />
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      {done ? (
        <div className="flex flex-wrap gap-2">
          {again && onOpenPractice ? (
            <Button onClick={() => void startAgain()} disabled={starting} data-testid="exam-form-again">
              {t('again')}
            </Button>
          ) : null}
          <Button
            variant={again && onOpenPractice ? 'outline' : 'default'}
            onClick={onBack}
            data-testid="exam-form-done-back"
          >
            {t('backToList')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function HistoryView({ locale, set, onBack }: { locale: string; set: SpaceSummary; onBack: () => void }) {
  const t = useTranslations('exam.form');
  const [turns, setTurns] = useState<FormTurn[] | null>(null);

  useEffect(() => {
    void loadTurns(set.id, locale).then((loaded) => setTurns(loaded ?? []));
  }, [set.id, locale]);

  return (
    <div className="mx-auto w-full max-w-content space-y-4" data-testid="exam-form-history-view">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="rounded-lg p-2 text-workspace-secondary hover:bg-workspace-hover"
          aria-label={t('backToList')}
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <h2 className="text-sm font-semibold text-workspace-text">{set.name}</h2>
      </div>
      {turns === null ? (
        <div className="flex justify-center py-6">
          <Loader2 className="h-5 w-5 animate-spin text-workspace-muted" />
        </div>
      ) : (
        // Read-only: every form frozen.
        <TurnList turns={turns} activeKey={null} />
      )}
    </div>
  );
}
