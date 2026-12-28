'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { jsonForScript } from '@/lib/site-seo';

/** The column's names take turns (kazispace-ui D87). The first is the one the server writes and search engines read. */
const NAMES = ['name1', 'name2', 'name3', 'name4'] as const;

declare global {
  interface Window {
    /** This visit's name: chosen once per page load, so the homepage and the column agree. */
    __kaziGuideName?: number;
  }
}

/** Runs in the page as it is, before React, so it uses nothing from outside itself. */
function takeTurn(count: number): number {
  if (window.__kaziGuideName === undefined) {
    window.__kaziGuideName = 0;
    try {
      const last = Number(window.localStorage.getItem('kazi_guide_name') ?? -1);
      window.__kaziGuideName = Number.isInteger(last) ? (Math.max(-1, last) + 1) % count : 0;
      window.localStorage.setItem('kazi_guide_name', String(window.__kaziGuideName));
    } catch {
      // No storage: always the first name.
    }
  }
  return window.__kaziGuideName;
}

/**
 * The script right behind the name puts this visit's name in place while the page is still being read, so the
 * reader never sees one name turn into another. React then starts from the same name.
 */
export function ColumnName() {
  const t = useTranslations('home.china.articles');
  const [index] = useState(() => (typeof window === 'undefined' ? 0 : takeTurn(NAMES.length)));
  const names = NAMES.map((key) => t(key));
  const script = `document.currentScript.previousElementSibling.textContent=${jsonForScript(names)}[(${takeTurn})(${NAMES.length})]`;
  return (
    <>
      <span data-testid="column-name" suppressHydrationWarning>
        {names[index]}
      </span>
      <script dangerouslySetInnerHTML={{ __html: script }} suppressHydrationWarning />
    </>
  );
}
