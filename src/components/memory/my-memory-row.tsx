'use client';

/**
 * Me · Settings: "My memory" (KAZI-1792; kazispace-ui my-memory.md, Where it opens). When Me opens it reads the
 * switch once with `GET /api/v1/me/memory/settings`, only for the row's value: `200` ⇒ On / Off; anything else ⇒ no
 * value. Since my-memory.md 0.3 / Me 0.8 (KAZI-1800) the row always shows for a signed-in user: Your English and
 * What you've practised do not depend on the memory service. ❌ Former: a plain `404` hid the row.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Brain, ChevronRight } from 'lucide-react';

import { Card, CardContent } from '@/components/ui/card';
import { getMemorySettings } from '@/lib/memory/api';

export function myMemoryHref(locale: string): string {
  return `/${locale}/memory`;
}

export function MyMemoryRow({ locale, authenticated }: { locale: string; authenticated: boolean }) {
  const t = useTranslations('mine.memory');
  const [state, setState] = useState<'unknown' | 'on' | 'off'>('unknown');

  useEffect(() => {
    if (!authenticated) return;
    let live = true;
    void getMemorySettings().then((res) => {
      if (!live) return;
      if (res.success && res.data && typeof res.data.memory_enabled === 'boolean') {
        setState(res.data.memory_enabled ? 'on' : 'off');
      }
    });
    return () => {
      live = false;
    };
  }, [authenticated]);

  if (!authenticated) return null;
  return (
    <Link href={myMemoryHref(locale)} className="block" data-testid="me-my-memory-row">
      <Card className="cursor-pointer transition-colors hover:border-primary">
        <CardContent className="flex items-center justify-between gap-3 p-4">
          <div className="flex min-w-0 items-center gap-3">
            <Brain className="h-5 w-5 text-workspace-secondary" />
            <span className="font-medium">{t('row')}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {state === 'on' || state === 'off' ? (
              <span className="text-sm text-workspace-secondary" data-testid="me-my-memory-value">
                {t(state)}
              </span>
            ) : null}
            <ChevronRight className="h-4 w-4 text-workspace-secondary" />
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
