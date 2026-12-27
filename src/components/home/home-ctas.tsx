'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { BRAND, type HomepageSite } from '@/lib/homepage-site';
import { useAuthStore } from '@/lib/store';
import { topLevelHref } from '@/lib/top-level-nav';
import { cn } from '@/lib/utils';

const PRIMARY =
  'inline-flex h-11 items-center justify-center whitespace-nowrap rounded-lg bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';
// Outlined form of the primary button: the secondary style is not designed yet (kazispace-ui button spec).
const SECONDARY =
  'inline-flex h-11 items-center justify-center whitespace-nowrap rounded-lg border border-workspace-border bg-white px-4 text-sm font-medium text-workspace-text transition-colors hover:bg-workspace-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

/**
 * The homepage's calls to action (kazispace-ui Homepage, "Calls to action"; D30).
 * Signed out: "Sign up" + "Log in", both to the sign-in screen. Signed in: "Open KaziSpace",
 * to Space. Until the session is known, the signed-out pair is drawn.
 */
export function HomeCtas({
  locale,
  placement,
  site = 'intl',
}: {
  locale: string;
  /** `bar`: top bar (Log in is a text button on narrow screens). `hero`: both. `closing`: primary only. */
  placement: 'bar' | 'hero' | 'closing';
  /** The China site's hero and closing say `home.china.start` (Homepage 0.9). */
  site?: HomepageSite;
}) {
  const t = useTranslations('home');
  const signUpLabel = t(site === 'cn' && placement !== 'bar' ? 'china.start' : 'signUp');
  const authReady = useAuthStore((s) => s.authReady);
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const signedIn = authReady && isLoggedIn;
  // A long "Sign up" (Russian, Uzbek) leaves no room for "Log in" in a phone's top bar. The hero, right
  // below, has both, and the sign-up screen links to signing in.
  const longLabel = t('signUp').length > 12;
  // 卡兹空间 beside the logo leaves less room on the narrowest phones (Homepage 0.10.2).
  const chineseName = site === 'cn' && t('china.brand') !== BRAND;
  const exam = topLevelHref(locale, 'exam');
  // After sign-in the visitor lands in Exam (Navigation 3.0, D36; ❌ former: Space).
  const login = `/${locale}/login?redirect=${encodeURIComponent(exam)}`;
  // "Sign up" opens the same screen titled for signing up (Homepage 0.4).
  const signUp = `${login}&mode=signup`;
  // Hidden but laid out: keeps the slot's width so nothing moves when the session is known.
  const hiddenProps = { 'aria-hidden': true, tabIndex: -1 } as const;

  const signedOut = (
    <div
      className={cn(
        'col-start-1 row-start-1 flex items-center',
        placement === 'bar' ? 'gap-2' : 'gap-3',
        signedIn && 'invisible'
      )}
      aria-hidden={signedIn || undefined}
    >
      {placement === 'hero' && (
        <>
          <Link href={signUp} className={PRIMARY} {...(signedIn ? hiddenProps : {})}>
            {signUpLabel}
          </Link>
          <Link href={login} className={SECONDARY} {...(signedIn ? hiddenProps : {})}>
            {t('logIn')}
          </Link>
        </>
      )}
      {placement === 'bar' && (
        <>
          <Link
            href={login}
            className={cn(
              SECONDARY,
              'max-md:border-transparent max-md:bg-transparent max-md:px-3',
              longLabel && 'max-[440px]:hidden',
              chineseName && 'max-[339px]:hidden'
            )}
            {...(signedIn ? hiddenProps : {})}
          >
            {t('logIn')}
          </Link>
          <Link href={signUp} className={cn(PRIMARY, longLabel && 'max-[440px]:px-3')} {...(signedIn ? hiddenProps : {})}>
            {t('signUp')}
          </Link>
        </>
      )}
      {placement === 'closing' && (
        <Link href={signUp} className={PRIMARY} {...(signedIn ? hiddenProps : {})}>
          {signUpLabel}
        </Link>
      )}
    </div>
  );

  return (
    <div
      className={cn('grid', placement === 'bar' ? 'justify-items-end' : placement === 'closing' ? 'justify-items-center' : 'justify-items-start')}
      data-testid={`home-cta-${placement}`}
    >
      {signedOut}
      {/* What a new account gets (Homepage 0.9.2): nothing to a visitor who already has one. */}
      {site === 'cn' && placement === 'hero' && (
        <p
          className={cn('row-start-2 mt-3 text-sm text-workspace-secondary', signedIn && 'invisible')}
          aria-hidden={signedIn || undefined}
          data-testid="home-signup-gift"
        >
          {t('china.signupGift')}
        </p>
      )}
      {signedIn && (
        <div className="col-start-1 row-start-1 flex items-center">
          <Link href={exam} className={cn(PRIMARY, placement === 'bar' && chineseName && 'max-[339px]:px-2')}>
            {t(site === 'cn' ? 'china.openApp' : 'openApp')}
          </Link>
        </div>
      )}
    </div>
  );
}
