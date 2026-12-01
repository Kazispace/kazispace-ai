import { isRetiredAppPath } from '@/lib/english-only';
import { visibleMissingMinimumFields } from '@/lib/profile-completion';
import type { NextBestActionItem } from '@/types';

/**
 * KAZI-1560: KaziSpace no longer offers job search, CVs or mock interviews, so a next-step card
 * never sends the user there. These action types render no card at all. `upgrade_to_unlock_more`
 * is an upgrade card (it opens the plan page) and stays, with new copy (kazispace-ui #133 R1).
 */
export const HIDDEN_NBA_ACTION_TYPES: ReadonlySet<string> = new Set([
  'edit_cv',
  'start_interview',
  'view_job_recommendations',
  'start_job_focused_preparation',
  'continue_highest_leverage_preparation',
  'return_via_new_job_opportunity',
]);

/**
 * Whether a next-step card must not render: a retired action type, or one whose target
 * (the backend `redirect_url` or the resolved app route) is a job / CV / interview page.
 * `resolvedHref` is locale-prefixed (`/{locale}/...`), as resolveNbaHref() returns it.
 */
export function isHiddenNbaAction(
  action: Pick<NextBestActionItem, 'action_type' | 'redirect_url'>,
  resolvedHref?: string,
  missingMinimum?: readonly string[]
): boolean {
  if (HIDDEN_NBA_ACTION_TYPES.has(action.action_type)) return true;
  // KAZI-1560 (ai #345 R1): the server may still count a user incomplete only for fields the
  // profile form no longer shows (career goal, target role…). Then "Complete your profile"
  // would open a form with nothing to fill in, so the card is not shown. When the user's
  // completion is unknown (`undefined`), the card stays.
  if (
    action.action_type === 'complete_profile' &&
    missingMinimum !== undefined &&
    visibleMissingMinimumFields(missingMinimum).length === 0
  ) {
    return true;
  }
  return isRetiredAppPath(action.redirect_url) || isRetiredAppPath(resolvedHref);
}

/**
 * Me's next-step card. ❌ Former (KAZI-72): `complete_profile` became `edit_cv` → `/cv/documents`
 * once clinic basics were met. ✅ KAZI-1560: CVs are no longer offered, so `complete_profile`
 * stays itself and points at the profile page.
 */
export function resolveMineNbaAction(action: NextBestActionItem): NextBestActionItem {
  if (action.action_type !== 'complete_profile') return action;
  // redirect_url is locale-agnostic; NbaActionCard uses resolveNbaHref().
  return { ...action, redirect_url: '/profile' };
}
