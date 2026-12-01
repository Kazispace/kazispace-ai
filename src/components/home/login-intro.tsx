'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CircleCheckBig, SlidersHorizontal, Timer } from 'lucide-react';

import { examsFor, siteForRequest, type HomepageSite } from '@/lib/homepage-site';

const FEATURES = [
  { id: 'micro', Icon: Timer },
  { id: 'adaptive', Icon: SlidersHorizontal },
  { id: 'feedback', Icon: CircleCheckBig },
] as const;
const TECH = ['native', 'memory', 'react'] as const;

/**
 * KAZI-1562 (kazispace-ui Homepage 0.5, "Sign-in screen"): the sign-in screen's left half from
 * 1024px. It repeats the homepage's own keys (heading, the three features, the technology names
 * and the site's exams), so the two never say different things. Nothing on it is a link.
 */
export function LoginIntro() {
  const t = useTranslations('home');
  // Which site this is comes from the address, which the server render of this client page does
  // not know. The chips are drawn only once it is known, so `.cn` never shows the two
  // international chips first and then five (#346 R1).
  const [site, setSite] = useState<HomepageSite | null>(null);
  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('site');
    setSite(siteForRequest(window.location.host, param).site);
  }, []);

  return (
    <div className="hidden flex-col justify-center gap-8 px-16 py-12 text-radio-text lg:flex" data-testid="login-intro">
      {/* Not a heading: it repeats the homepage's hero line; the screen's h1 is its title (#346 R1). */}
      <p className="max-w-[460px] text-[30px] font-semibold leading-tight">{t('hero.title')}</p>
      <ul className="flex flex-col gap-5">
        {FEATURES.map(({ id, Icon }) => (
          <li key={id} className="flex items-start gap-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-radio-surface text-radio-secondary">
              <Icon className="h-5 w-5" aria-hidden />
            </span>
            <span className="flex flex-col gap-1">
              <span className="text-base font-semibold">{t(`features.${id}.title`)}</span>
              <span className="text-sm text-radio-secondary">{t(`features.${id}.body`)}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="text-[13px] font-medium text-radio-muted">
        {TECH.map((id) => t(`tech.${id}.title`)).join(' · ')}
      </p>
      <div className="flex min-h-[34px] flex-wrap gap-2" data-testid="login-exams">
        {(site ? examsFor(site) : []).map((id) => (
          <span
            key={id}
            data-exam={id}
            className="rounded-full border border-radio-muted px-3 py-1.5 text-[13px] font-medium text-radio-secondary"
          >
            {t(`exams.${id}`)}
          </span>
        ))}
      </div>
    </div>
  );
}
