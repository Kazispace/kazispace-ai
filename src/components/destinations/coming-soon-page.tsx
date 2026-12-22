'use client';

import { useTranslations } from 'next-intl';

/**
 * KAZI-1733 (kazispace-ui D72 (4); Navigation, "The China site"): until the Listening destination ships on
 * the China site, an old radio address (a link, a share, a bookmark) opens this blank screen. It says only
 * `studio.comingSoon`; nothing on it can be tapped, and no destination in the tab bar or the rail is current
 * (`resolveTopLevelDestination` answers null here). It asks the server nothing.
 */
export function ComingSoonPage() {
  const t = useTranslations('studio');
  return (
    <div className="flex h-full items-center justify-center px-4" data-testid="coming-soon-page">
      <p className="text-sm text-muted-foreground">{t('comingSoon')}</p>
    </div>
  );
}
