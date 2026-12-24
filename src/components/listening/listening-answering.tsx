'use client';

/**
 * Answering (KAZI-1737; kazispace-ui easy-listening.md, "Answering", "Dictation page" 3–5): the questions or
 * the blanks, Check answers with its rules, the result, the feedback box, the credit line and Try again.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Check, Loader2, X } from 'lucide-react';

import { RegionError } from '@/components/listening/listening-screen';
import type { ListeningAudio } from '@/components/listening/use-listening-audio';
import {
  PENDING_RECHECK_MS,
  checkAnswers,
  firstChargeNoteSeen,
  formatRemaining,
  markFirstChargeNoteSeen,
  newAttemptId,
} from '@/lib/fun-listening/attempt';
import {
  postFunListeningAttempt,
  postFunListeningDictation,
  postFunListeningDictationCheck,
} from '@/lib/fun-listening/api';
import { RADIO_ACCENT } from '@/lib/radio/theme';
import { subscriptionHref } from '@/lib/top-level-nav';
import { cn } from '@/lib/utils';
import type {
  FunListeningAttemptResult,
  FunListeningBlank,
  FunListeningItemDetail,
  FunListeningSubtitle,
} from '@/types/fun-listening';

type Phase = 'answering' | 'checking' | 'result' | 'pending' | 'gaveUp';

interface ChoiceResult {
  qid: string;
  choice: number;
  correct: boolean;
  answer: number;
  explanation_zh?: string | null;
  evidence_cues?: number[];
}

interface BlankResult {
  blank: number;
  text: string;
  correct: boolean;
  expected?: string | null;
  note_zh?: string | null;
}

/** The stretch of audio a set of captions covers, or null. */
function rangeOf(subtitles: FunListeningSubtitle[], cues: number[]): [number, number] | null {
  const hit = subtitles.filter((s) => cues.includes(s.index));
  if (hit.length === 0) return null;
  return [Math.min(...hit.map((s) => s.start_ms)), Math.max(...hit.map((s) => s.end_ms))];
}

export function ListeningAnswering({
  locale,
  item,
  band,
  audio,
  onGone,
  onReload,
}: {
  locale: string;
  item: FunListeningItemDetail;
  band: string | null;
  audio: ListeningAudio;
  onGone: () => void;
  /** Asks for the practice again (an attempt still being finished). */
  onReload: () => void;
}) {
  const t = useTranslations('listening');
  const tStates = useTranslations('states');
  const dictation = item.kind === 'dictation';
  const [phase, setPhase] = useState<Phase>(
    item.attempt_pending ? 'pending' : item.last_attempt ? 'result' : 'answering'
  );
  const [result, setResult] = useState<FunListeningAttemptResult | null>(item.last_attempt ?? null);
  const [choices, setChoices] = useState<Record<string, number>>({});
  const [texts, setTexts] = useState<Record<number, string>>({});
  const [checkedOnce, setCheckedOnce] = useState(Boolean(item.last_attempt));
  const [failed, setFailed] = useState(false);
  // A 14-to-17 pause's message, shown where Check answers is (Who sees it: Age rules).
  const [pausedMessage, setPausedMessage] = useState<string | null>(null);
  const [wrongKind, setWrongKind] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  // Bumped by Try again so the dictation starts over at sentence 1 with no old check marks (#402 review).
  const [round, setRound] = useState(0);
  // Kept after a failure, so the resend uses the same id and nothing is charged twice.
  const pendingId = useRef<string | null>(null);

  useEffect(() => {
    if (phase !== 'pending') return;
    const timer = setTimeout(onReload, PENDING_RECHECK_MS);
    return () => clearTimeout(timer);
  }, [phase, onReload]);

  // The page asked again (Earlier result): once the practice is no longer being finished, show its result.
  // The page is not remounted for this, so the audio keeps playing.
  useEffect(() => {
    if (phase !== 'pending' || item.attempt_pending) return;
    if (item.last_attempt) {
      setResult(item.last_attempt);
      setCheckedOnce(true);
      setPhase('result');
    } else {
      setPhase('answering');
    }
  }, [phase, item.attempt_pending, item.last_attempt]);

  // A dictation can be checked as soon as one blank is filled: empty blanks go as "" and count as wrong
  // (the user, 2026-12-24: 「不能随时提交答案，全部听完也不能提交答案」). Questions still need every answer.
  const allAnswered = dictation
    ? item.blanks.some((b) => (texts[b.blank] ?? '').trim() !== '')
    : item.questions.length > 0 && item.questions.every((q) => q.qid && choices[q.qid] != null);
  // ❌ Until 2026-12-24 the answer could be sent only after half the audio had played. The user removed that
  // gate (browser test: the button stayed grey); a hint stays until half has played.
  const halfOk = audio.heardHalf || checkedOnce;
  const canSubmit = phase === 'answering' && allAnswered;

  const send = useCallback(
    (attemptId: string) =>
      dictation
        ? postFunListeningDictation(item.item_id, {
            attempt_id: attemptId,
            answers: item.blanks.map((b) => ({ blank: b.blank, text: texts[b.blank] ?? '' })),
          })
        : postFunListeningAttempt(item.item_id, {
            attempt_id: attemptId,
            band,
            answers: item.questions.map((q) => ({ qid: q.qid as string, choice: choices[q.qid as string] })),
          }),
    [dictation, item, texts, choices, band]
  );

  const doCheck = async () => {
    const id = pendingId.current ?? newAttemptId();
    pendingId.current = id;
    setFailed(false);
    setPausedMessage(null);
    setPhase('checking');
    const outcome = await checkAnswers(id, send);
    if (outcome.kind === 'result') {
      pendingId.current = null;
      setResult(outcome.result);
      setCheckedOnce(true);
      setPhase('result');
    } else if (outcome.kind === 'gaveUp') {
      pendingId.current = null;
      setPhase('gaveUp');
    } else if (outcome.kind === 'gone') {
      onGone();
    } else if (outcome.kind === 'paused') {
      pendingId.current = outcome.attemptId;
      setPausedMessage(outcome.message ?? tStates('notSent'));
      setPhase('answering');
    } else if (outcome.kind === 'wrongKind') {
      pendingId.current = null;
      setWrongKind(true);
      setPhase('answering');
    } else if (outcome.kind === 'incomplete') {
      pendingId.current = null;
      setPhase('answering');
    } else {
      pendingId.current = outcome.attemptId;
      setFailed(true);
      setPhase('answering');
    }
  };

  const submit = () => {
    if (!canSubmit) return;
    if (!firstChargeNoteSeen()) {
      setNoteOpen(true);
      return;
    }
    void doCheck();
  };

  const tryAgain = () => {
    pendingId.current = null;
    setChoices({});
    setTexts({});
    setResult(null);
    setRound((r) => r + 1);
    setPhase('answering');
  };

  if (wrongKind)
    return (
      <RegionError
        testId="listening-answer-error"
        onRetry={() => {
          setWrongKind(false);
          onReload();
        }}
      />
    );

  if (phase === 'pending') {
    return (
      <p className="py-4 text-sm text-radio-secondary" data-testid="listening-attempt-pending">
        {t('attemptPending')}
      </p>
    );
  }

  const showing = phase === 'result' && result ? result : null;
  const choiceResults = (showing?.results ?? []) as unknown as ChoiceResult[];
  const blankResults = (showing?.results ?? []) as unknown as BlankResult[];

  return (
    <section className="flex flex-col gap-4 py-3" data-testid="listening-answering">
      {dictation ? (
        <DictationText
          key={round}
          itemId={item.item_id}
          subtitles={item.subtitles}
          blanks={item.blanks}
          bank={item.bank ?? null}
          texts={texts}
          onText={(n, v) => setTexts((s) => ({ ...s, [n]: v }))}
          results={showing ? blankResults : null}
          audio={audio}
          disabled={phase !== 'answering'}
        />
      ) : (
        item.questions.map((q, qi) => {
          const qid = q.qid as string;
          const r = showing ? choiceResults.find((x) => x.qid === qid) : undefined;
          const range = r?.evidence_cues ? rangeOf(item.subtitles, r.evidence_cues) : null;
          return (
            <fieldset key={qid} className="flex flex-col gap-2" data-testid={`listening-question-${qid}`}>
              <legend className="mb-1 text-sm font-medium text-radio-text">
                {qi + 1}. {q.stem_en}
              </legend>
              <div role="radiogroup" className="flex flex-col gap-2">
                {q.options.map((opt, oi) => {
                  const chosen = (r ? r.choice : choices[qid]) === oi;
                  const right = r != null && r.answer === oi;
                  return (
                    <label
                      key={oi}
                      className={cn(
                        'flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-radio-surface px-4 py-2 text-sm text-radio-text',
                        chosen && 'ring-2 ring-radio-ring'
                      )}
                    >
                      <input
                        type="radio"
                        name={`q-${qid}`}
                        checked={chosen}
                        disabled={phase !== 'answering'}
                        onChange={() => setChoices((s) => ({ ...s, [qid]: oi }))}
                        data-testid={`listening-option-${qid}-${oi}`}
                        className="accent-radio-ring"
                      />
                      <span className="flex-1">{opt}</span>
                      {right ? <Check className="h-4 w-4" aria-label={t('result.correct')} data-testid={`listening-right-${qid}`} /> : null}
                    </label>
                  );
                })}
              </div>
              {r ? (
                <div className="flex flex-col items-start gap-1 text-sm" data-testid={`listening-result-${qid}`}>
                  <p className="flex items-center gap-1 font-medium text-radio-text">
                    {r.correct ? <Check className="h-4 w-4" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
                    {r.correct ? t('result.correct') : t('result.wrong')}
                  </p>
                  {r.explanation_zh ? <p className="text-radio-secondary">{r.explanation_zh}</p> : null}
                  {range ? (
                    <button
                      type="button"
                      onClick={() => audio.playRange(range[0], range[1])}
                      data-testid={`listening-replay-${qid}`}
                      className="min-h-9 rounded-lg border border-radio-muted px-3 text-xs text-radio-text"
                    >
                      {t('replayLine')}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </fieldset>
          );
        })
      )}

      {phase === 'answering' || phase === 'checking' ? (
        <div className="flex flex-col items-start gap-1">
          <button
            type="button"
            onClick={submit}
            disabled={!canSubmit}
            data-testid="listening-submit"
            className={cn(
              'inline-flex h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium disabled:opacity-50',
              RADIO_ACCENT
            )}
          >
            {phase === 'checking' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {t('submit')}
          </button>
          {phase === 'answering' && dictation && !allAnswered ? (
            <p className="text-xs text-radio-muted" data-testid="listening-fill-one">
              {t('dictation.fillOne')}
            </p>
          ) : null}
          {phase === 'answering' && !halfOk ? (
            <p className="text-xs text-radio-muted" data-testid="listening-listen-first">
              {t('listenFirst')}
            </p>
          ) : null}
          {failed ? (
            <p className="text-xs text-radio-muted" data-testid="listening-not-sent">
              {tStates('notSent')}
            </p>
          ) : null}
          {pausedMessage ? (
            <p className="text-xs text-radio-secondary" role="status" data-testid="listening-check-paused">
              {pausedMessage}
            </p>
          ) : null}
        </div>
      ) : null}

      {phase === 'checking' ? (
        <FeedbackBox>
          <p aria-live="polite" data-testid="listening-feedback-loading">
            {t('feedback.loading')}
          </p>
        </FeedbackBox>
      ) : null}
      {phase === 'gaveUp' ? (
        <FeedbackBox>
          <p aria-live="polite" data-testid="listening-feedback-gave-up">
            {t('feedback.gaveUp')}
          </p>
        </FeedbackBox>
      ) : null}

      {showing ? <ResultFooter locale={locale} result={showing} onTryAgain={tryAgain} /> : null}

      {noteOpen ? (
        <FirstChargeDialog
          onOk={() => {
            markFirstChargeNoteSeen();
            setNoteOpen(false);
            void doCheck();
          }}
          onClose={() => setNoteOpen(false)}
        />
      ) : null}
    </section>
  );
}

function FeedbackBox({ aiLabel, children }: { aiLabel?: boolean; children: React.ReactNode }) {
  const t = useTranslations('listening.feedback');
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-radio-surface-raised px-4 py-3 text-sm text-radio-text" data-testid="listening-feedback">
      {aiLabel ? (
        <span className="self-start rounded-full bg-radio-surface px-2 py-0.5 text-xs text-radio-secondary" data-testid="listening-feedback-ai">
          {t('aiLabel')}
        </span>
      ) : null}
      {children}
    </div>
  );
}

/** The feedback box by `feedback.status`, the credit line, and Try again. */
function ResultFooter({
  locale,
  result,
  onTryAgain,
}: {
  locale: string;
  result: FunListeningAttemptResult;
  onTryAgain: () => void;
}) {
  const t = useTranslations('listening');
  const fb = result.feedback;
  const points = fb.points.filter((p) => p.note_zh);
  const pointList = points.length ? (
    <ul className="list-disc pl-5 text-radio-secondary">
      {points.map((p, i) => (
        <li key={i}>{p.note_zh}</li>
      ))}
    </ul>
  ) : null;
  return (
    <div className="flex flex-col gap-3" data-testid="listening-result">
      {fb.status === 'ok' ? (
        <FeedbackBox aiLabel>
          <div aria-live="polite">
            {fb.text_zh ? <p className="whitespace-pre-line">{fb.text_zh}</p> : null}
            {pointList}
          </div>
        </FeedbackBox>
      ) : fb.status === 'fallback' ? (
        <FeedbackBox>
          <div aria-live="polite">{pointList}</div>
        </FeedbackBox>
      ) : fb.status === 'insufficient' ? (
        <FeedbackBox>
          <div aria-live="polite" className="flex flex-col items-start gap-2">
            {pointList}
            <p data-testid="listening-feedback-insufficient">{t('feedback.insufficient')}</p>
            <Link
              href={`${subscriptionHref(locale, { fromListening: true })}&first=pack`}
              data-testid="listening-feedback-buy"
              className="inline-flex min-h-9 items-center rounded-lg border border-radio-muted px-3 text-xs text-radio-text"
            >
              {t('feedback.buy')}
            </Link>
          </div>
        </FeedbackBox>
      ) : null}
      {result.charge.status === 'consumed' ? (
        <p className="text-xs text-radio-muted" data-testid="listening-charge-used">
          {t('charge.used', { n: Number(formatRemaining(result.charge.remaining)) })}
        </p>
      ) : null}
      <button
        type="button"
        onClick={onTryAgain}
        data-testid="listening-try-again"
        className="min-h-11 self-start rounded-lg border border-radio-muted px-3 text-sm text-radio-text"
      >
        {result.charge.status === 'consumed' ? t('retryCharged') : t('retry')}
      </button>
    </div>
  );
}

function FirstChargeDialog({ onOk, onClose }: { onOk: () => void; onClose: () => void }) {
  const t = useTranslations('listening');
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    ok.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab') {
        // One control: focus stays on it.
        e.preventDefault();
        ok.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-describedby="listening-first-charge-note"
        data-testid="listening-first-charge"
        onClick={(e) => e.stopPropagation()}
        className="flex max-w-sm flex-col gap-4 rounded-xl bg-radio-surface p-5 text-radio-text"
      >
        <p id="listening-first-charge-note" className="text-sm">
          {t('firstChargeNote')}
        </p>
        <button
          ref={ok}
          type="button"
          onClick={onOk}
          data-testid="listening-first-charge-ok"
          className={cn('inline-flex h-11 items-center justify-center rounded-lg px-4 text-sm font-medium', RADIO_ACCENT)}
        >
          {t('firstChargeOk')}
        </button>
      </div>
    </div>
  );
}

/**
 * The dictation (redesign 2026-12-24, PRD ruling 31; kazispace-ui easy-listening.md "Dictation page"): one sentence
 * at a time. Each sentence plays and stops at its end; "Play again" repeats it, "Next sentence" shows and plays the
 * next. A blank is filled by tapping a word in the word bank (the default when there is one) or by typing, with the
 * answer's first letter as a hint. Each filled blank is checked at once (free; right or wrong, never the answer).
 * After Check answers: right or wrong per blank; a wrong blank shows what it should be and a note, and a tap on it
 * plays its sentence.
 */
function DictationText({
  itemId,
  subtitles,
  blanks,
  bank,
  texts,
  onText,
  results,
  audio,
  disabled,
}: {
  itemId: string;
  subtitles: FunListeningSubtitle[];
  blanks: FunListeningBlank[];
  bank: string[] | null;
  texts: Record<number, string>;
  onText: (blank: number, value: string) => void;
  results: BlankResult[] | null;
  audio: ListeningAudio;
  disabled: boolean;
}) {
  const t = useTranslations('listening');
  const lines = [...subtitles].sort((a, b) => a.index - b.index);
  // After checking (or an earlier result) every sentence shows.
  // `visible` already shows every line while there are results, so a fresh start is always sentence 1.
  const [shown, setShown] = useState(1);
  // The sentence being listened to: Previous / Next move it, Play again plays it, and it is highlighted.
  const [current, setCurrent] = useState(0);
  const visible = results ? lines : lines.slice(0, shown);
  // Plain playback from the main player moves the current sentence with the audio and shows each sentence it
  // reaches (#404 review). Not while one sentence plays (Previous / Next / Play again): `timeupdate` can stop a
  // little past its end, which would jump the highlight to the next sentence.
  const followed = audio.playing && !audio.rangePlaying && !results;
  const followAt = followed ? lines.reduce((acc, s, i) => (s.start_ms <= audio.positionMs ? i : acc), 0) : null;
  useEffect(() => {
    if (followAt == null) return;
    setCurrent(followAt);
    setShown((n) => Math.max(n, followAt + 1));
  }, [followAt]);
  const [typing, setTyping] = useState(!bank || bank.length === 0);
  const [active, setActive] = useState<number | null>(null);
  // One blank's quick check: true / false, or absent while unchecked (or changed since).
  const [checks, setChecks] = useState<Record<number, boolean>>({});
  const asked = useRef<Record<number, string>>({});

  const blanksOn = (cue: number) =>
    blanks
      .filter((b) => b.cue === cue && b.start != null && b.end != null)
      .sort((a, b) => (a.start as number) - (b.start as number));
  const openBlanks = visible.flatMap((s) => blanksOn(s.index)).map((b) => b.blank);
  const firstEmpty = openBlanks.find((n) => (texts[n] ?? '').trim() === '') ?? null;
  const target = active != null && openBlanks.includes(active) ? active : firstEmpty;

  const quickCheck = (blank: number, value: string) => {
    const text = value.trim();
    if (!text || asked.current[blank] === text) return;
    asked.current[blank] = text;
    void postFunListeningDictationCheck(itemId, { blank, text }).then((res) => {
      // A later edit wins: only keep the answer for the text still in the box.
      if (res.success && res.data && asked.current[blank] === text) {
        setChecks((s) => ({ ...s, [blank]: res.data!.correct }));
      }
    });
  };
  const setText = (blank: number, value: string) => {
    onText(blank, value);
    setChecks((s) => {
      if (!(blank in s)) return s;
      const next = { ...s };
      delete next[blank];
      return next;
    });
    delete asked.current[blank];
  };
  const pick = (word: string) => {
    if (target == null || disabled) return;
    setText(target, word);
    quickCheck(target, word);
    setActive(null);
  };
  const playLine = (i: number) => {
    const s = lines[i];
    if (s) audio.playRange(s.start_ms, s.end_ms);
  };
  const next = () => {
    const i = Math.min(current + 1, lines.length - 1);
    setCurrent(i);
    setShown((n) => Math.max(n, i + 1));
    playLine(i);
  };
  const previous = () => {
    const i = Math.max(current - 1, 0);
    setCurrent(i);
    playLine(i);
  };
  const used = new Set(Object.values(texts).map((v) => v.trim().toLowerCase()));

  return (
    <div className="flex flex-col gap-3" data-testid="listening-dictation">
      {results ? null : (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-radio-muted" data-testid="listening-dictation-progress">
            {t('dictation.sentenceOf', { n: current + 1, total: lines.length })}
          </span>
          {lines.length > 1 ? (
            // Always there on a multi-sentence dictation, disabled on sentence 1, so it can be found
            // (user, 2026-12-24: did not see Previous on the page).
            <button
              type="button"
              onClick={previous}
              disabled={current === 0}
              data-testid="listening-dictation-previous"
              className="min-h-9 rounded-lg border border-radio-muted px-3 text-xs text-radio-text disabled:opacity-40"
            >
              {t('dictation.previous')}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => playLine(current)}
            data-testid="listening-dictation-play"
            className="min-h-9 rounded-lg border border-radio-muted px-3 text-xs text-radio-text"
          >
            {t('dictation.playAgain')}
          </button>
          {current < lines.length - 1 ? (
            <button
              type="button"
              onClick={next}
              data-testid="listening-dictation-next"
              className={cn('min-h-9 rounded-lg px-3 text-xs font-medium', RADIO_ACCENT)}
            >
              {t('dictation.next')}
            </button>
          ) : null}
        </div>
      )}
      {visible.map((s) => {
        const parts: React.ReactNode[] = [];
        let at = 0;
        for (const b of blanksOn(s.index)) {
          const start = b.start as number;
          const end = b.end as number;
          if (start > at) parts.push(<span key={`t${at}`}>{s.en.slice(at, start)}</span>);
          const r = results?.find((x) => x.blank === b.blank);
          const value = r ? r.text : texts[b.blank] ?? '';
          const quick = r ? undefined : checks[b.blank];
          const label =
            r && !r.correct && r.expected
              ? `${t('dictation.blank', { n: b.blank })}. ${t('dictation.expected', { text: r.expected })}`
              : t('dictation.blank', { n: b.blank });
          parts.push(
            <span key={`b${b.blank}`} className="inline-flex flex-col align-baseline">
              <span className="inline-flex items-center">
                {typing || r ? (
                  <input
                    type="text"
                    value={value}
                    disabled={disabled}
                    placeholder={b.hint ? `${b.hint}…` : undefined}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    onChange={(e) => setText(b.blank, e.target.value)}
                    onBlur={(e) => quickCheck(b.blank, e.target.value)}
                    aria-label={label}
                    data-testid={`listening-blank-${b.blank}`}
                    size={Math.max(4, end - start)}
                    className="mx-1 rounded border-b border-radio-muted bg-radio-surface px-1 text-radio-text"
                  />
                ) : (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      if (value) setText(b.blank, '');
                      setActive(b.blank);
                    }}
                    aria-label={label}
                    aria-pressed={target === b.blank}
                    data-testid={`listening-blank-${b.blank}`}
                    style={{ minWidth: `${Math.max(4, end - start)}ch` }}
                    className={cn(
                      'mx-1 min-h-8 rounded border-b border-radio-muted bg-radio-surface px-2 text-radio-text',
                      target === b.blank && 'ring-2 ring-radio-ring'
                    )}
                  >
                    {value || '\u00a0'}
                  </button>
                )}
                {quick === true ? (
                  <Check className="h-3 w-3" aria-label={t('result.correct')} data-testid={`listening-blank-ok-${b.blank}`} />
                ) : quick === false ? (
                  <X className="h-3 w-3" aria-label={t('result.wrong')} data-testid={`listening-blank-no-${b.blank}`} />
                ) : null}
              </span>
              {r ? (
                <button
                  type="button"
                  disabled={r.correct}
                  onClick={() => audio.playRange(s.start_ms, s.end_ms)}
                  data-testid={`listening-blank-result-${b.blank}`}
                  className="mx-1 text-left text-xs text-radio-secondary"
                >
                  <span className="inline-flex items-center gap-1 font-medium text-radio-text">
                    {r.correct ? <Check className="h-3 w-3" aria-hidden /> : <X className="h-3 w-3" aria-hidden />}
                    {r.correct ? t('result.correct') : t('result.wrong')}
                  </span>
                  {!r.correct && r.expected ? <span className="block">{t('dictation.expected', { text: r.expected })}</span> : null}
                  {!r.correct && r.note_zh ? <span className="block">{r.note_zh}</span> : null}
                </button>
              ) : null}
            </span>
          );
          at = end;
        }
        if (at < s.en.length) parts.push(<span key={`t${at}`}>{s.en.slice(at)}</span>);
        return (
          <p
            key={s.index}
            aria-current={!results && s.index === lines[current]?.index ? 'true' : undefined}
            className={cn(
              'rounded px-1 text-sm leading-8 text-radio-text',
              !results && s.index === lines[current]?.index && 'bg-radio-surface ring-1 ring-radio-ring'
            )}
            data-testid={`listening-dictation-line-${s.index}`}
          >
            {parts}
          </p>
        );
      })}
      {results || !bank || bank.length === 0 ? null : (
        <div className="flex flex-col gap-2">
          {typing ? null : (
            <div role="group" aria-label={t('dictation.bank')} className="flex flex-wrap gap-2" data-testid="listening-word-bank">
              {bank.map((w) => (
                <button
                  key={w}
                  type="button"
                  disabled={disabled || target == null || used.has(w.toLowerCase())}
                  onClick={() => pick(w)}
                  data-testid={`listening-bank-${w}`}
                  className={cn(
                    'min-h-9 rounded-full bg-radio-surface px-3 text-sm text-radio-text disabled:opacity-50'
                  )}
                >
                  {w}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => setTyping((v) => !v)}
            data-testid="listening-dictation-mode"
            className="self-start text-xs text-radio-secondary underline"
          >
            {typing ? t('dictation.useBank') : t('dictation.typeInstead')}
          </button>
        </div>
      )}
    </div>
  );
}
