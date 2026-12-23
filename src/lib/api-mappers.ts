import type { CreditBalance, ProfileCompletion, SearchPrefs, User } from '@/types';
import { nativeLanguageFromApi } from '@/lib/native-language';
import type { BillingSummary, CurrentPlan } from '@/types';

function mapProfileCompletion(raw: Record<string, unknown>): ProfileCompletion | undefined {
  const block = raw.profile_completion as Record<string, unknown> | undefined;
  if (!block) return undefined;
  return {
    minimumComplete: Boolean(block.minimum_complete),
    missingMinimum: Array.isArray(block.missing_minimum)
      ? (block.missing_minimum as string[])
      : [],
    overallPct: Number(block.overall_pct ?? 0),
    minimumFieldsCompleted: Number(block.minimum_fields_completed ?? 0),
    minimumFieldsTotal: Number(block.minimum_fields_total ?? 0),
  };
}

/** KAZI-1691: read `preferences.search`; anything missing or malformed reads as the default. */
export function searchPrefsFromApi(preferences: unknown): SearchPrefs {
  const search =
    preferences && typeof preferences === 'object'
      ? ((preferences as Record<string, unknown>).search as Record<string, unknown> | undefined)
      : undefined;
  const lang = search?.answer_language;
  return {
    deep: search?.deep !== false,
    answerLanguage: lang === 'en' || lang === 'zh' ? lang : null,
  };
}

/** KAZI-1750 (client contract 2.15.0): `user_no` is 10 characters, one site letter + 9 digits. */
const USER_NO = /^[cg]\d{9}$/;

/** The user number from `/me`, or `null` when it is missing or not in the contract's shape. */
export function userNoFromApi(value: unknown): string | null {
  return typeof value === 'string' && USER_NO.test(value) ? value : null;
}

export function mapUserFromApi(raw: Record<string, unknown>): User {
  const profile = (raw.profile ?? {}) as Record<string, unknown>;
  const userId = raw.user_id ?? raw.id ?? '';
  const userNo = userNoFromApi(raw.user_no);

  return {
    id: String(userId),
    userNo,
    // kazispace-ui Me 0.5: no name ⇒ the user number in its place; ⛔ never the internal id (it used to be
    // `User ${userId}`). An empty name lets the screen show its own fallback.
    displayName: String(raw.display_name ?? profile.display_name ?? userNo ?? ''),
    email: raw.email as string | undefined,
    phone: raw.phone as string | undefined,
    country: (raw.primary_country ?? profile.country) as string | undefined,
    primaryLocale: (raw.primary_locale ?? profile.primary_locale) as string | undefined,
    careerGoal: profile.career_goal as string | undefined,
    targetRole: profile.target_role as string | undefined,
    englishLevel: profile.english_level as string | undefined,
    nativeLanguage: nativeLanguageFromApi(raw.native_language),
    weeklyHoursBudget: profile.weekly_hours_budget as number | null | undefined,
    currentStatus: profile.current_status as string | undefined,
    education: (profile.education_text ?? profile.education) as string | undefined,
    experience: (profile.experience_text ?? profile.experience) as string | undefined,
    profileCompletion: mapProfileCompletion(raw),
    // KAZI-1436 (unified user system v1.7.4 §5.1.1 ④). An older backend without these fields never asks.
    birthYearMonth: typeof raw.birth_year_month === 'string' ? raw.birth_year_month : null,
    ageBand:
      raw.age_band === 'under_14' || raw.age_band === '14_17' || raw.age_band === 'adult'
        ? raw.age_band
        : null,
    needsAge: raw.needs_age === true,
    timeZone: typeof raw.time_zone === 'string' ? raw.time_zone : null,
    searchPrefs: searchPrefsFromApi(raw.preferences),
    preferencesUpdatedAt:
      typeof raw.preferences_updated_at === 'string' ? raw.preferences_updated_at : null,
    createdAt: String(raw.first_value_at ?? raw.created_at ?? ''),
    updatedAt: String(raw.hook_state_updated_at ?? raw.updated_at ?? ''),
  };
}

export function parseCreditBalance(summary: BillingSummary): CreditBalance {
  const buckets = summary.credits?.by_bucket ?? {};
  const balance = summary.credits?.balance ?? 0;

  // Backend by_bucket keys today: free_trial, subscription, addon (no interview split yet)
  const interviewFromBucket =
    (buckets.interview as number | undefined) ??
    (buckets.mock_interview as number | undefined);

  return {
    cvCredits: balance,
    // TODO: map interview credits when backend exposes a dedicated bucket
    interviewCredits: interviewFromBucket ?? 0,
  };
}

export function planBadgeKey(plan: CurrentPlan | null): 'freeTrialBadge' | 'proBadge' | 'sprintBadge' {
  const planType = plan?.plan_type ?? '';
  if (planType.startsWith('sprint')) return 'sprintBadge';
  if (planType.includes('pro')) return 'proBadge';
  return 'freeTrialBadge';
}

/** Pro / Sprint subscribers see full IRP detail (gap list, tags, badges). */
export function isProPlan(plan: CurrentPlan | null): boolean {
  const planType = plan?.plan_type ?? '';
  return planType.includes('pro') || planType.startsWith('sprint');
}

/** E.164 prefixes the OTP API accepts. US numbers are +1 plus 10 digits. */
export const SUPPORTED_PHONE_PATTERN = /^\+(1\d{10}|7\d{8,12}|998\d{8,12}|86\d{8,12})$/;

export function isValidOtpPhone(phone: string): boolean {
  return SUPPORTED_PHONE_PATTERN.test(phone.replace(/\s/g, ''));
}
