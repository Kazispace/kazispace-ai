'use client';

/**
 * My memory 0.3 (KAZI-1800; kazispace-ui my-memory.md, D83): the two read-only sections above About you.
 *
 * - **Your English**: the passport's overall and per-skill levels, never other numbers ("no screen contradicts the
 *   passport"), with the practice-estimate note and a link to Passport mode. Ability off on the server ⇒ the whole
 *   section is not shown.
 * - **What you've practised**: one row per feature that has something to show (Easy Listening, Scenario English,
 *   Exam practice), each opening that feature's history. A row that is not available (`403` / `404`), empty, or
 *   failed is hidden; a failed one adds the "partial" line. This section never shows an error in place of rows.
 *
 * Neither depends on the memory service: they render whatever About you does.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronRight } from 'lucide-react';

import { LIST_GROUP } from '@/components/messages/list-group';
import { useEnglishAbility } from '@/hooks/use-english-ability';
import { getFunListeningStats } from '@/lib/fun-listening/api';
import { isFunListeningLocale, listeningTabHref } from '@/lib/fun-listening/routes';
import { getLatestScenarioRecord } from '@/lib/scenario/api';
import { isScenarioLocale, sceneRecordsHref } from '@/lib/scenario/routes';
import { writeExamMode, type ExamMode } from '@/lib/exam-mode';
import { passportLevel, passportOverallScore, type PassportLevel } from '@/lib/english-tutor/passport-view';
import { topLevelHref } from '@/lib/top-level-nav';
import { cn } from '@/lib/utils';
import type { ApiResponse } from '@/types';
import type { EnglishAbility, EnglishPassportSkill } from '@/types/english-ability';

const SKILLS: readonly EnglishPassportSkill[] = ['writing', 'speaking', 'grammar', 'vocabulary'];
export const SECTION_HEADING = 'text-base font-semibold text-workspace-text';

/** A `403` or `404`: the feature is not open to this user here. Hidden, not an error. */
function notOffered(res: ApiResponse<unknown>): boolean {
  return !res.success && (res.status === 403 || res.status === 404);
}

/** `passport_overall` `null` and no level sent: nothing measured yet. */
export function hasNoLevel(ability: EnglishAbility): boolean {
  const levels = ability.passport_levels ?? {};
  return passportOverallScore(ability) == null && !Object.values(levels).some((v) => typeof v === 'string' && v);
}

function skillScore(ability: EnglishAbility, skill: EnglishPassportSkill): number | null {
  if (skill === 'writing' || skill === 'speaking') return ability.modalities?.[skill]?.current ?? null;
  const cell = ability.objective?.[skill];
  return cell && typeof cell.score === 'number' ? cell.score : null;
}

function Pill({ level, testId }: { level: PassportLevel | null; testId: string }) {
  const t = useTranslations('english.ability');
  if (!level) {
    return (
      <span data-testid={testId} className="text-sm text-workspace-secondary">
        —
      </span>
    );
  }
  return (
    <span data-testid={testId} className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-white">
      {t('level', { level })}
    </span>
  );
}

function ExamLink({
  locale,
  mode,
  className,
  testId,
  children,
}: {
  locale: string;
  mode: ExamMode;
  className?: string;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={topLevelHref(locale, 'exam')} onClick={() => writeExamMode(mode)} className={className} data-testid={testId}>
      {children}
    </Link>
  );
}

export function useAbilityForMemory(enabled: boolean) {
  return useEnglishAbility({ enabled, refreshKey: null });
}

export function YourEnglish({
  locale,
  ability,
}: {
  locale: string;
  ability: ReturnType<typeof useAbilityForMemory>;
}) {
  const t = useTranslations('mine.memory.english');
  const tA = useTranslations('english.ability');
  const tCommon = useTranslations('common');
  const { state, refetch } = ability;
  if (state.kind === 'unavailable') return null;

  let body: React.ReactNode;
  if (state.kind === 'loading') {
    body = <div aria-busy="true" className="h-24 animate-pulse rounded-xl bg-workspace-hover" data-testid="my-memory-english-loading" />;
  } else if (state.kind === 'error') {
    body = (
      <div className="flex items-center justify-between gap-3 rounded-xl bg-workspace-hover px-4 py-3" data-testid="my-memory-english-error">
        <span className="text-sm text-workspace-text">{tA('error')}</span>
        <button type="button" onClick={() => void refetch()} className="min-h-11 text-sm font-medium text-primary">
          {tCommon('tryAgain')}
        </button>
      </div>
    );
  } else if (hasNoLevel(state.ability)) {
    body = (
      <p className="py-2 text-sm text-workspace-secondary" data-testid="my-memory-english-empty">
        {t('empty')}
      </p>
    );
  } else {
    const a = state.ability;
    const overall = passportOverallScore(a);
    const levels = [passportLevel(a, 'overall', overall), ...SKILLS.map((s) => passportLevel(a, s, skillScore(a, s)))];
    body = (
      <>
        <ul className={LIST_GROUP}>
          <li className="flex items-center justify-between gap-3 px-4 py-3" data-testid="my-memory-english-overall">
            <span className="text-sm font-semibold text-workspace-text">{tA('overall')}</span>
            <span className="flex items-center gap-2">
              <Pill level={levels[0]} testId="my-memory-level-overall" />
              {overall != null ? (
                <span className="text-sm text-workspace-text">
                  {overall.toFixed(2)} {tA('outOf')}
                </span>
              ) : null}
            </span>
          </li>
          {SKILLS.map((skill, i) => (
            <li key={skill} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-sm text-workspace-text">{tA(`modality.${skill}`)}</span>
              <Pill level={levels[i + 1]} testId={`my-memory-level-${skill}`} />
            </li>
          ))}
        </ul>
        {levels.some(Boolean) ? (
          <p className="mt-2 text-xs text-workspace-secondary" data-testid="my-memory-level-note">
            {tA('levelNote')}
          </p>
        ) : null}
      </>
    );
  }

  return (
    <section className="mt-6" aria-labelledby="my-memory-english-heading" data-testid="my-memory-english">
      <h2 id="my-memory-english-heading" className={SECTION_HEADING}>
        {t('title')}
      </h2>
      <div className="mt-3">{body}</div>
      {state.kind === 'ready' || state.kind === 'error' ? (
        <ExamLink locale={locale} mode="passport" testId="my-memory-english-details" className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-primary">
          {t('details')}
        </ExamLink>
      ) : null}
    </section>
  );
}

type Row = { key: 'listening' | 'scenes' | 'exam'; label: string; line: string };
type Read = 'loading' | 'hidden' | 'failed' | { line: string };

export function Footprint({
  locale,
  ability,
}: {
  locale: string;
  ability: ReturnType<typeof useAbilityForMemory>;
}) {
  const t = useTranslations('mine.memory.footprint');
  const tListening = useTranslations('listening');
  const tScenes = useTranslations('scenes');
  const tExam = useTranslations('exam.mode');
  const [listening, setListening] = useState<Read>(() => (isFunListeningLocale(locale) ? 'loading' : 'hidden'));
  const [scenes, setScenes] = useState<Read>(() => (isScenarioLocale(locale) ? 'loading' : 'hidden'));

  useEffect(() => {
    let live = true;
    if (isFunListeningLocale(locale)) {
      void getFunListeningStats().then((res) => {
        if (!live) return;
        if (res.success && res.data) {
          const s = res.data;
          const any = (s.finished ?? 0) > 0 || (s.listen_minutes ?? 0) > 0 || (s.vocab_count ?? 0) > 0;
          setListening(
            any
              ? { line: t('listening', { minutes: s.listen_minutes ?? 0, finished: s.finished ?? 0, words: s.vocab_count ?? 0 }) }
              : 'hidden'
          );
        } else setListening(notOffered(res) ? 'hidden' : 'failed');
      });
    }
    if (isScenarioLocale(locale)) {
      void getLatestScenarioRecord().then((res) => {
        if (!live) return;
        const rec = res.success ? res.data?.records?.[0] : undefined;
        if (res.success) {
          if (!rec) return setScenes('hidden');
          const zh = locale.toLowerCase().startsWith('zh');
          const title = (zh ? rec.title_zh || rec.title_en : rec.title_en || rec.title_zh) || '';
          const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(rec.at));
          setScenes({ line: t('scenes', { title, date }) });
        } else setScenes(notOffered(res) ? 'hidden' : 'failed');
      });
    }
    return () => {
      live = false;
    };
    // `t` changes identity per render in tests; the reads run once per locale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  let exam: Read = 'loading';
  if (ability.state.kind === 'ready') {
    const p = ability.state.ability.objective_progress;
    const grammar = p?.grammar?.done ?? 0;
    const vocabulary = p?.vocabulary?.done ?? 0;
    // `done` is progress toward a level (it stops at `needed`), not a question count: it only says "some practice".
    exam = p && grammar + vocabulary > 0 ? { line: t('exam') } : 'hidden';
  } else if (ability.state.kind !== 'loading') exam = 'hidden';

  const reads: Array<[Row['key'], string, Read]> = [
    ['listening', tListening('title'), listening],
    ['scenes', tScenes('title'), scenes],
    ['exam', tExam('form'), exam],
  ];
  const rows: Row[] = reads.flatMap(([key, label, r]) => (typeof r === 'object' ? [{ key, label, line: r.line }] : []));
  const loading = reads.some(([, , r]) => r === 'loading');
  const partial = reads.some(([, , r]) => r === 'failed');

  const rowClass = 'flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-workspace-hover';
  const inner = (row: Row) => (
    <>
      <span className="min-w-0">
        <span className="block text-base text-workspace-text">{row.label}</span>
        <span className="mt-0.5 block text-xs text-workspace-secondary">{row.line}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-workspace-secondary" />
    </>
  );

  return (
    <section className="mt-6" aria-labelledby="my-memory-footprint-heading" data-testid="my-memory-footprint">
      <h2 id="my-memory-footprint-heading" className={SECTION_HEADING}>
        {t('title')}
      </h2>
      <div className="mt-3">
        {rows.length > 0 ? (
          <ul className={LIST_GROUP}>
            {rows.map((row) => (
              <li key={row.key}>
                {row.key === 'exam' ? (
                  <ExamLink locale={locale} mode="form" className={rowClass} testId="my-memory-footprint-exam">
                    {inner(row)}
                  </ExamLink>
                ) : (
                  <Link
                    href={row.key === 'listening' ? listeningTabHref(locale, 'history') : sceneRecordsHref(locale)}
                    className={rowClass}
                    data-testid={`my-memory-footprint-${row.key}`}
                  >
                    {inner(row)}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        {loading ? (
          <div aria-busy="true" className={cn('h-14 animate-pulse rounded-xl bg-workspace-hover', rows.length > 0 && 'mt-3')} data-testid="my-memory-footprint-loading" />
        ) : rows.length === 0 && !partial ? (
          <p className="py-2 text-sm text-workspace-secondary" data-testid="my-memory-footprint-empty">
            {t('empty')}
          </p>
        ) : null}
        {partial && !loading ? (
          <p className="mt-2 text-xs text-workspace-secondary" data-testid="my-memory-footprint-partial">
            {t('partial')}
          </p>
        ) : null}
      </div>
    </section>
  );
}
