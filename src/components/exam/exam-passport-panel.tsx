'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';

import { EppPassportHome } from '@/components/english/epp-passport-home';
import { EnglishAbilitySection } from '@/components/spaces/panels/english-ability-section';
import { useEnglishAbility } from '@/hooks/use-english-ability';
import { useEnglishProfile } from '@/hooks/use-english-profile';
import { useWorkspaceAssets } from '@/hooks/use-workspace-assets';
import { EPP_PROFILE_ENABLED } from '@/lib/constants';
import { hasObjectiveProgress, PASSPORT_SECTION_HEADING, passportOverallScore } from '@/lib/english-tutor/passport-view';
import { buildClinicHubHref } from '@/lib/hub-entry';
import { WORKSPACE_ASSET_HUB_SCOPE } from '@/lib/workspace-assets-constants';

/**
 * Exam's Passport mode, 「能力护照」 / "Ability passport" (KAZI-1695; kazispace-ui Exam 0.17 "Passport mode", D67).
 *
 * The English passport moved here from Studio, which no longer shows it. Same readings, read-only, same order:
 * - the passport level and its dimensions, when the user has one; else `exam.passport.empty` in caption size, and
 *   since Exam 0.23 (KAZI-1755) only when the ability has no overall score either, and since 0.27 only when grammar
 *   and vocabulary have no progress either (that row then says how far the user is);
 * - the ability measured from practice, compact and read-only (`variant="passport"`, Exam 0.17.3 "Ability"): no
 *   「练这个」, trend, "last N" range, trend line or skill-area prefix; practice buttons stay in Chat and Level Sprint;
 * - the user's English reports (the current English objects, labelled `studio.objects.english`), each opening
 *   in Studio, where the object lives; not shown when there are none, Try again in their place when they fail to load;
 * - two actions side by side: `exam.passport.practise` switches Exam to Chat mode, and `exam.passport.sprint`
 *   (Exam 0.19, KAZI-1755) switches to Form mode (Level Sprint); both are tab switches.
 * It reads the same data Studio's section read; nothing new is asked of the server.
 * ❌ Former (KAZI-1171): `StudioPassport` in Studio, whose action linked to the English space.
 */
export function ExamPassportPanel({
  authenticated,
  onPractise,
  onSprint,
}: {
  authenticated: boolean;
  onPractise: () => void;
  /** KAZI-1755 (Exam 0.19 "Action"): switches Exam to Form mode (Level Sprint). */
  onSprint: () => void;
}) {
  const t = useTranslations('exam.passport');
  const { profile, profileStatus } = useEnglishProfile({
    enabled: EPP_PROFILE_ENABLED && authenticated,
  });
  const hasPassport = profile != null && (profileStatus === 'ready' || profileStatus === 'active');
  // KAZI-1755 (Exam 0.23): the empty line only when Ability has no overall score either. Same query as the
  // section below (shared cache, one request). While it loads, the line waits rather than flashing.
  // KAZIOP-96: opening the passport always rereads (`'always'`, as the section below does), so a reading the
  // start-level card cached before a practice is not what the passport decides on.
  const { state: abilityState } = useEnglishAbility({
    enabled: authenticated,
    refreshKey: null,
    refetchOnMount: 'always',
  });
  const abilityPending = authenticated && abilityState.kind === 'loading';
  const abilityHasScore = abilityState.kind === 'ready' && passportOverallScore(abilityState.ability) != null;
  const abilityHasProgress = abilityState.kind === 'ready' && hasObjectiveProgress(abilityState.ability);
  const showEmpty = !hasPassport && !abilityPending && !abilityHasScore && !abilityHasProgress;

  return (
    <div data-testid="exam-passport" className="mx-auto flex w-full max-w-content flex-col gap-3">
      {hasPassport && profile ? <EppPassportHome profile={profile} className="p-0" /> : null}
      {showEmpty ? (
        <p className="text-xs text-workspace-secondary" data-testid="exam-passport-empty">
          {t('empty')}
        </p>
      ) : null}
      {authenticated ? <EnglishAbilitySection variant="passport" /> : null}
      {authenticated ? <EnglishReports /> : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onPractise}
          data-testid="exam-passport-practise"
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          {t('practise')}
        </button>
        <button
          type="button"
          onClick={onSprint}
          data-testid="exam-passport-sprint"
          className="rounded-lg border border-primary px-4 py-2 text-sm font-medium text-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          {t('sprint')}
        </button>
      </div>
    </div>
  );
}

/** The user's English reports, read-only (Exam 0.17 "Passport mode": not shown when there are none). */
function EnglishReports() {
  const locale = useLocale();
  const tObjects = useTranslations('studio.objects');
  const tCommon = useTranslations('common');
  const { items, isLoading, error, refresh } = useWorkspaceAssets(
    { scope: WORKSPACE_ASSET_HUB_SCOPE, category: 'english', includeHistory: false },
    true
  );
  const reports = items.filter((item) => item.is_current);

  if (isLoading) {
    return (
      <div data-testid="exam-passport-reports-loading" aria-hidden className="flex flex-col gap-2">
        <div className="h-4 w-24 animate-pulse rounded bg-workspace-border" />
        <div className="h-10 animate-pulse rounded-xl bg-workspace-border" />
      </div>
    );
  }
  if (error) {
    return (
      <p data-testid="exam-passport-reports-error" className="text-sm text-workspace-secondary">
        {/* Only Try again in the part's place (Exam 0.17 "States"); the server's raw message is not shown. */}
        <button
          type="button"
          onClick={() => void refresh()}
          className="font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          {tCommon('tryAgain')}
        </button>
      </p>
    );
  }
  if (reports.length === 0) return null;
  return (
    <section data-testid="exam-passport-reports" className="flex flex-col gap-2">
      {/* Exam 0.23 "Type": a section heading, `text.style.heading`. */}
      <h2 data-testid="exam-passport-reports-heading" className={`${PASSPORT_SECTION_HEADING} text-workspace-text`}>
        {tObjects('english')}
      </h2>
      <ul className="flex flex-col gap-2">
        {reports.map((asset) => (
          <li key={asset.asset_id}>
            <Link
              href={buildClinicHubHref(locale, asset.asset_id)}
              data-testid="exam-passport-report"
              className="block rounded-xl border border-workspace-border px-3 py-2 text-sm text-workspace-text hover:bg-workspace-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              {asset.display_name}
              {asset.subtitle ? (
                <span className="block text-xs text-workspace-secondary">{asset.subtitle}</span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
