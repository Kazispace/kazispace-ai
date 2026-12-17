'use client';

import { useTranslations } from 'next-intl';

import { EppPassportHome } from '@/components/english/epp-passport-home';
import { EnglishAbilitySection } from '@/components/spaces/panels/english-ability-section';
import { useEnglishProfile } from '@/hooks/use-english-profile';
import { EPP_PROFILE_ENABLED } from '@/lib/constants';

/**
 * Exam's Passport mode, 「能力护照」 / "Ability passport" (KAZI-1695; kazispace-ui Exam 0.17 "Passport mode", D67).
 *
 * The English passport moved here from Studio, which no longer shows it. Same readings, read-only, same order:
 * - the passport level and its dimensions, when the user has one (else `exam.passport.empty`);
 * - the ability measured from practice: no 「练这个」 here, practice buttons stay in Chat and Level Sprint;
 * - one action, `exam.passport.practise`, which switches Exam to Chat mode, where practice happens.
 * It reads the same data Studio's section read; nothing new is asked of the server.
 * ❌ Former (KAZI-1171): `StudioPassport` in Studio, whose action linked to the English space.
 */
export function ExamPassportPanel({
  authenticated,
  onPractise,
}: {
  authenticated: boolean;
  onPractise: () => void;
}) {
  const t = useTranslations('exam.passport');
  const { profile, profileStatus } = useEnglishProfile({
    enabled: EPP_PROFILE_ENABLED && authenticated,
  });
  const hasPassport = profile != null && (profileStatus === 'ready' || profileStatus === 'active');

  return (
    <div data-testid="exam-passport" className="mx-auto flex w-full max-w-content flex-col gap-3">
      {hasPassport && profile ? <EppPassportHome profile={profile} className="p-0" /> : null}
      {!hasPassport ? (
        <p className="text-sm text-workspace-secondary" data-testid="exam-passport-empty">
          {t('empty')}
        </p>
      ) : null}
      {authenticated ? <EnglishAbilitySection /> : null}
      <button
        type="button"
        onClick={onPractise}
        data-testid="exam-passport-practise"
        className="self-start rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        {t('practise')}
      </button>
    </div>
  );
}
