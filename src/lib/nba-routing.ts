import { topLevelHref } from '@/lib/top-level-nav';

/** Next steps that open Exam (kazispace-ui User journey 0.4). */
export const EXAM_ACTIONS: ReadonlySet<string> = new Set([
  'start_assessment',
  'practice_weak_area',
  'continue_practice',
  'return_to_practice',
  // KAZI-1841 (User journey 0.6): on Exam it is the Today's practice card at the top.
  'daily_practice',
  'use_pro_to_accelerate_results',
]);

/**
 * KAZI-1564 (ai #349 R1): no row names a job, CV or interview page. Those pages are deleted;
 * their next steps render no card (`isHiddenNbaAction`), and the middleware sends any old link
 * to Exam.
 */
const REDIRECT_TO_SEGMENT: Record<string, string> = {
  '/onboarding': 'chat',
  '/billing': 'subscription',
};

const ACTION_TO_SEGMENT: Record<string, string> = {
  complete_profile: 'profile',
  upgrade_to_unlock_more: 'subscription',
  pay_upgrade: 'subscription',
};

/** Map backend `redirect_url` / `action_type` to a locale-prefixed app route. */
export function resolveNbaHref(
  locale: string,
  redirectUrl: string,
  actionType: string
): string {
  // KAZI-1560: completing the profile always opens the profile page (it used to follow
  // `/onboarding` into chat, or be swapped for the CV builder on Me).
  if (actionType === 'complete_profile') return `/${locale}/profile`;
  // KAZI-1563 (kazispace-ui User journey 0.4): the learning cards, and Pro for a subscriber,
  // open Exam whatever path the server sends.
  if (EXAM_ACTIONS.has(actionType)) return topLevelHref(locale, 'exam');
  const segment =
    REDIRECT_TO_SEGMENT[redirectUrl] ?? ACTION_TO_SEGMENT[actionType];
  if (segment) {
    return `/${locale}/${segment}`;
  }
  if (redirectUrl.startsWith('/')) {
    const trimmed = redirectUrl.replace(/^\//, '').split('/')[0];
    if (trimmed && !trimmed.includes('.')) {
      return `/${locale}/${trimmed}`;
    }
  }
  return `/${locale}/chat`;
}
