import { Drama, GraduationCap, Headphones, Inbox, User, type LucideIcon } from 'lucide-react';

import type { TopLevelDestination } from '@/lib/top-level-nav';

/**
 * The icons of the five top-level destinations, shared by the mobile tab bar and the
 * desktop navigation rail (kazispace-ui D31, D36; KAZI-1485): Exam is exam English, Listening
 * listening practice with the personal radio as one of its tabs (KAZI-1737, D72: Lucide `headphones`; ❌ former
 * Radio, `radio`), Scenes role-play in real-life scenes, Messages what the user receives
 * (not a conversation: Exam's chat is the conversation), Me the account.
 */
export const TOP_LEVEL_ICONS: Record<TopLevelDestination, LucideIcon> = {
  exam: GraduationCap,
  listening: Headphones,
  scenes: Drama,
  messages: Inbox,
  me: User,
};
