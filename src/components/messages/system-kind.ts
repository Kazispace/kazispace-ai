import { BookOpen, CalendarDays, CreditCard, Gift, Megaphone, ShieldCheck, type LucideIcon } from 'lucide-react';

import type { SystemMessageCategory } from '@/types/messages';

/** The six kinds and their icons (messages.md, Kinds). */
const ICONS: Record<SystemMessageCategory, LucideIcon> = {
  learning: BookOpen,
  reward: Gift,
  activity: CalendarDays,
  announcement: Megaphone,
  security: ShieldCheck,
  account: CreditCard,
};

/** A kind this app does not know is drawn as an announcement. */
export function systemKindOf(category: string): SystemMessageCategory {
  return category in ICONS ? (category as SystemMessageCategory) : 'announcement';
}

export function systemKindIcon(category: string): LucideIcon {
  return ICONS[systemKindOf(category)];
}
