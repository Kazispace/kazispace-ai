/**
 * `/login?method=wechat` opens the card on the WeChat QR step (kazispace-ui Sign-in 0.14). Only
 * the WeChat callback page's Back uses it: that visitor was told to go back and scan again.
 */
export function wechatRetryHref(locale: string, redirect: string | null): string {
  const query = new URLSearchParams({ method: 'wechat' });
  if (redirect) query.set('redirect', redirect);
  return `/${locale}/login?${query.toString()}`;
}

/**
 * Which button opened the sign-in screen (kazispace-ui Homepage 0.4): the homepage's
 * "Sign up" links add mode=signup. Read from the page's searchParams on the server, so
 * the first paint already has the right title.
 */
export type LoginMode = 'signup' | 'login';

export function loginModeFromSearchParams(searchParams?: { mode?: string | string[] }): LoginMode {
  const m = searchParams?.mode;
  return (Array.isArray(m) ? m[0] : m) === 'signup' ? 'signup' : 'login';
}
