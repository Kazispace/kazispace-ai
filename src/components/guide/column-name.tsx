'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

/** The column's names take turns (kazispace-ui D87). The first is the one the server writes and search engines read. */
const NAMES = ['name1', 'name2', 'name3', 'name4'] as const;
const STORAGE_KEY = 'kazi_guide_name';

/** This visit's name: chosen once per page load, so the homepage and the column agree. */
let turn: number | null = null;

function takeTurn(): number {
  if (turn === null) {
    turn = 0;
    try {
      const last = Number(window.localStorage.getItem(STORAGE_KEY) ?? -1);
      turn = Number.isInteger(last) ? (Math.max(-1, last) + 1) % NAMES.length : 0;
      window.localStorage.setItem(STORAGE_KEY, String(turn));
    } catch {
      // No storage: always the first name.
    }
  }
  return turn;
}

export function ColumnName() {
  const t = useTranslations('home.china.articles');
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(takeTurn()), []);
  return <span data-testid="column-name">{t(NAMES[index])}</span>;
}
