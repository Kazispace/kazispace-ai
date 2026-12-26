'use client';

/**
 * Me · Settings: "My memory" (KAZI-1792; kazispace-ui my-memory.md, Where it opens). When Me opens it reads the
 * switch once with `GET /api/v1/me/memory/settings`: `200` ⇒ the row with On / Off as its value; not answered yet,
 * `503` or no answer ⇒ the row with no value (the screen shows its own error); a plain `404` ⇒ no row: memory is
 * not available on this server, which is not an error to show.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Brain, ChevronRight } from 'lucide-react';

import { Card, CardContent } from '@/components/ui/card';
import { getMemorySettings, isMemoryOff } from '@/lib/memory/api';

export function myMemoryHref(locale: string): string {
  return `/${locale}/memory`;
}

export function MyMemoryRow({ locale, authenticated }: { locale: string; authenticated: boolean }) {
  const t = useTranslations('mine.memory');
  const [state, setState] = useState<'unknown' | 'on' | 'off' | 'hidden'>('unknown');

  useEffect(() => {
    if (!authenticated) return;
    let live = true;
    void getMemorySettings().then((res) => {
      if (!live) return;
      if (res.success && res.data && typeof res.data.memory_enabled === 'boolean') {
        setState(res.data.memory_enabled ? 'on' : 'off');
      } else if (isMemoryOff(res)) {
        setState('hidden');
      }
    });
    return () => {
      live = false;
    };
  }, [authenticated]);

  if (!authenticated || state === 'hidden') return null;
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
