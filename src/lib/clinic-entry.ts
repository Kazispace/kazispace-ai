/**
 * The main chat's entry URL (session nav, Me, surfaces).
 *
 * ❌ Former (`cv-entry.ts`): also the CV builder's entry URLs (`?open_cv=1`, `/cv`). ✅ KAZI-1564:
 * the CV builder is gone; an old `/cv` link redirects to Exam (middleware) and `?open_cv=1` on
 * the chat is ignored.
 */
export function buildClinicChatHref(locale: string): string {
  return `/${locale}/chat`;
}
