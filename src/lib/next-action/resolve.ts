import type { ChatNextAction } from '@/types/chat-envelope';
import { getCompleteProfileHref } from '@/lib/profile-routing';
import { subscriptionHref } from '@/lib/top-level-nav';

import {
  resolveInSpaceChatPrompt,
  type InSpaceChatPromptType,
} from '@/lib/next-action/i18n-prompts';

const IN_SPACE_CHAT_PROMPT_TYPES = new Set<string>(['english_tutor']);

function isInSpaceChatPromptType(type: string): type is InSpaceChatPromptType {
  return IN_SPACE_CHAT_PROMPT_TYPES.has(type);
}

function normalizeAppPath(locale: string, rawPath: string): string | null {
  const path = rawPath.trim();
  if (!path || /^https?:\/\//i.test(path)) return null;
  if (path.startsWith(`/${locale}/`) || path === `/${locale}`) return path;
  if (path.startsWith('/')) return `/${locale}${path}`;
  return `/${locale}/${path.replace(/^\//, '')}`;
}

/**
 * Next actions are buttons under a chat reply, so the sub-screens they open must
 * go back to Chat (kazispace-ui page header spec, "Back target"). An explicit
 * backend `path` to plan or profile gets the same marker unless it has a query.
 */
function markOpenedFromChat(locale: string, href: string): string {
  if (href === `/${locale}/subscription`) return subscriptionHref(locale, { fromChat: true });
  if (href === `/${locale}/profile`) return getCompleteProfileHref(locale, { returnToChat: true });
  return href;
}

/**
 * Optional deep-link for Clinic/Space next_actions (KAZI-321).
 * ❌ Former: `open_interview`, `open_list` and `view_job_recommendations` opened the interview and
 * job pages, and a `/cv` path opened the CV rail. ✅ KAZI-1564: those pages are gone (their actions
 * are never rendered, `english-only.ts`; an old `/cv`, `/jobs` or `/interview` path redirects to Exam).
 */
export function resolveNextActionHref(
  locale: string,
  action: ChatNextAction
): string | null {
  const explicit = action.path?.trim();
  if (explicit) {
    const href = normalizeAppPath(locale, explicit);
    return href ? markOpenedFromChat(locale, href) : null;
  }

  switch (action.type) {
    case 'complete_profile':
      return getCompleteProfileHref(locale, { returnToChat: true });
    case 'upgrade_pro':
    case 'unlock_pro':
      return subscriptionHref(locale, { fromChat: true });
    default:
      return null;
  }
}

/** User message to send in the current Clinic/Space thread (no Hub hop). */
export function resolveNextActionChatPrompt(
  action: ChatNextAction,
  locale: string
): string | null {
  const payload = action.payload?.trim();
  if (payload) return payload;
  if (!isInSpaceChatPromptType(action.type)) return null;
  return resolveInSpaceChatPrompt(locale, action.type);
}
