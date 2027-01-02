'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMessages, useTranslations } from 'next-intl';
import { CalendarCheck, Gauge, RotateCcw, Sparkles, Target, Timer, User, Zap, type LucideIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { isHiddenNbaAction } from '@/lib/nba-display';
import { resolveNbaHref } from '@/lib/nba-routing';
import { useAuthStore } from '@/lib/store';
import { getExamCatalog } from '@/lib/exam-form/api';
import { writeExamMode } from '@/lib/exam-mode';
import { cn } from '@/lib/utils';
import type { NextBestActionItem } from '@/types';

const ACTION_ICONS: Record<string, LucideIcon> = {
  complete_profile: User,
  start_assessment: Gauge,
  practice_weak_area: Target,
  continue_practice: Timer,
  return_to_practice: RotateCcw,
  daily_practice: CalendarCheck,
  use_pro_to_accelerate_results: Sparkles,
  pay_upgrade: Zap,
};

function actionI18nKey(actionType: string): string {
  return actionType.replace(/[^a-z0-9_]/gi, '_');
}

type NbaMessages = Record<string, { title?: string; description?: string } | string>;

function resolveNbaCopy(
  messages: NbaMessages,
  t: ReturnType<typeof useTranslations<'nba'>>,
  actionKey: string,
  field: 'title' | 'description',
  apiFallback: string
): string {
  const actionEntry = messages[actionKey];
  if (actionEntry && typeof actionEntry === 'object' && actionEntry[field]) {
    return t(`${actionKey}.${field}` as 'complete_profile.title');
  }
  const defaultEntry = messages.default;
  if (defaultEntry && typeof defaultEntry === 'object' && defaultEntry[field]) {
    return t(`default.${field}` as 'default.title');
  }
  return apiFallback || t(`default.${field}` as 'default.title');
}

interface NbaActionCardProps {
  locale: string;
  action: NextBestActionItem;
  className?: string;
}

export function NbaActionCard({ locale, action, className }: NbaActionCardProps) {
  const t = useTranslations('nba');
  const router = useRouter();
  const missingMinimum = useAuthStore((s) => s.user?.profileCompletion?.missingMinimum);
  const messages = (useMessages().nba ?? {}) as NbaMessages;
  const key = actionI18nKey(action.action_type);
  const Icon = ACTION_ICONS[action.action_type] ?? Sparkles;
  const href = resolveNbaHref(locale, action.redirect_url, action.action_type);

  const title = resolveNbaCopy(messages, t, key, 'title', action.title);
  const description = resolveNbaCopy(
    messages,
    t,
    key,
    'description',
    action.description
  );

  // KAZI-1560: job / CV / interview next steps are no longer offered — render no card.
  if (isHiddenNbaAction(action, href, missingMinimum)) return null;

  return (
    <div
      className={cn(
        'rounded-xl border border-blue-200 bg-gradient-to-br from-blue-50 to-white p-4 shadow-sm',
        className
      )}
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-primary mb-2">
        {t('sectionTitle')}
      </p>
      <div className="flex gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white border border-blue-100 text-primary">
          <Icon className="h-5 w-5" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-kazi-navy">{title}</h3>
          <p className="text-xs text-gray-600 mt-1 leading-relaxed">{description}</p>
          <Button size="sm" className="mt-3" asChild>
            <Link
              href={href}
              onClick={
                action.action_type === 'start_assessment'
                  ? (e) => {
                      // A modified or middle click keeps the browser's own behaviour (#348 R1).
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      void openAssessment(href, router.push);
                    }
                  : undefined
              }
            >
              {t('cta')}
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * KAZI-1563 (kazispace-ui User journey 0.4): "See your level" opens Exam in Form mode, where a set
 * is scored, when the user has an exam Form mode can serve; otherwise in Chat mode, where Serík can
 * give a short check. The choice is remembered as Exam's last-used mode (`kazi.exam.mode`, Exam
 * 0.1.1), so later visits to Exam open in that mode too, as if the user had picked it (#348 R1).
 */
export async function openAssessment(href: string, go: (href: string) => void): Promise<void> {
  const catalog = await getExamCatalog().catch(() => null);
  writeExamMode(catalog && catalog.exams.length > 0 ? 'form' : 'chat');
  go(href);
}
