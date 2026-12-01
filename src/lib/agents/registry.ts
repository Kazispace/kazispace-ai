import type { SupportedLocale } from '@/lib/constants';

export type AgentStatus = 'available' | 'coming_soon';

export interface AgentRegistryEntry {
  agentId: string;
  emoji: string;
  status: AgentStatus;
  name: Record<SupportedLocale, string>;
  description: Record<SupportedLocale, string>;
  promptHint: Record<SupportedLocale, string>;
}

/**
 * The agents a user can open. KAZI-1564: KaziSpace is an English-learning partner; the job
 * search, CV and mock interview agents are gone (❌ Former: job_search, cv_builder,
 * mock_interview, career_sprint were listed here too).
 */
export const AGENT_REGISTRY: AgentRegistryEntry[] = [
  {
    agentId: 'english_tutor',
    emoji: '🗣️',
    status: 'available',
    name: {
      en: 'English Coach',
      ru: 'Тренер по английскому',
      kk: 'Ағылшын жаттықтырушысы',
      uz: 'Ingliz murabbiyi',
      zh: '英语教练',
    },
    description: {
      en: 'Your English level and passport',
      ru: 'Ваш уровень английского и паспорт',
      kk: 'Ағылшын деңгейіңіз бен паспортыңыз',
      uz: 'Ingliz tili darajangiz va pasportingiz',
      zh: '你的英语水平和护照',
    },
    promptHint: {
      en: 'Practise English for your exam',
      ru: 'Потренируйте английский для экзамена',
      kk: 'Емтиханыңызға ағылшын тілін жаттықтырыңыз',
      uz: 'Imtihoningiz uchun ingliz tilini mashq qiling',
      zh: '为你的考试练英语',
    },
  },
];

/** A retired agent: only its name, so old sessions and banners that name it still render. */
export interface RetiredAgentEntry {
  agentId: string;
  emoji: string;
  status: 'retired';
  name: Record<SupportedLocale, string>;
}

/**
 * KAZI-1560 / KAZI-1564: the job search, CV and mock interview agents. They cannot be opened,
 * switched to or referred to any more; an old session, parked banner or history row that names
 * one shows this name.
 */
const RETIRED_AGENTS: readonly RetiredAgentEntry[] = [
  {
    agentId: 'job_search',
    emoji: '🎯',
    status: 'retired',
    name: {
      en: 'Job Search Expert',
      ru: 'Эксперт по поиску работы',
      kk: 'Жұмыс іздеу сарапшысы',
      uz: 'Ish qidirish mutaxassisi',
      zh: '求职专家',
    },
  },
  {
    agentId: 'cv_builder',
    emoji: '📄',
    status: 'retired',
    name: {
      en: 'CV Builder',
      ru: 'Конструктор резюме',
      kk: 'Түйіндеме құрастырушы',
      uz: 'Rezyume yaratuvchi',
      zh: '简历助手',
    },
  },
  {
    agentId: 'mock_interview',
    emoji: '🎤',
    status: 'retired',
    name: {
      en: 'Interview Coach',
      ru: 'Тренер по собеседованиям',
      kk: 'Сұхбат жаттықтырушысы',
      uz: 'Suhbat murabbiyi',
      zh: '面试教练',
    },
  },
  {
    agentId: 'career_sprint',
    emoji: '🏃',
    status: 'retired',
    name: {
      en: 'Career Sprint',
      ru: 'Карьерный спринт',
      kk: 'Мансаптық спринт',
      uz: 'Karyera sprint',
      zh: '职业冲刺',
    },
  },
];

export const RETIRED_CAREER_AGENT_IDS: ReadonlySet<string> = new Set(
  RETIRED_AGENTS.map((agent) => agent.agentId)
);

export function isListedAgent(agentId: string | null | undefined): boolean {
  return Boolean(agentId) && !RETIRED_CAREER_AGENT_IDS.has(agentId as string);
}

/** The agents the UI offers (welcome view, switcher, agent list). */
export const LISTED_AGENT_REGISTRY: AgentRegistryEntry[] = AGENT_REGISTRY.filter((agent) =>
  isListedAgent(agent.agentId)
);

/**
 * For display only (a session row, a banner, a header): the agent's entry, or a retired agent's
 * name. ⛔ Not for deciding whether an agent can be opened: use `AGENT_REGISTRY` for that.
 */
export function findAgentEntry(
  agentId: string | null | undefined
): AgentRegistryEntry | RetiredAgentEntry | undefined {
  if (!agentId) return undefined;
  return (
    AGENT_REGISTRY.find((agent) => agent.agentId === agentId) ??
    RETIRED_AGENTS.find((agent) => agent.agentId === agentId)
  );
}

export function getAgentLabel(
  agent: AgentRegistryEntry,
  locale: string,
  field: 'name' | 'description' | 'promptHint'
): string;
export function getAgentLabel(
  agent: AgentRegistryEntry | RetiredAgentEntry,
  locale: string,
  field: 'name'
): string;
export function getAgentLabel(
  agent: AgentRegistryEntry | RetiredAgentEntry,
  locale: string,
  field: 'name' | 'description' | 'promptHint'
): string {
  const loc = locale as SupportedLocale;
  const labels = field === 'name' ? agent.name : (agent as AgentRegistryEntry)[field];
  return labels[loc] ?? labels.en;
}

/**
 * Quick-reply chips shown in expert mode (UX §3.3). KAZI-1560 / KAZI-1564: the job/CV/interview
 * agents' chips are gone with the agents.
 */
export const AGENT_QUICK_REPLIES: Record<
  string,
  Record<SupportedLocale, string[]>
> = {
  english_tutor: {
    en: ['Quick 5-min test', 'Speaking practice', 'View my passport'],
    ru: ['Быстрый тест 5 мин', 'Устная практика', 'Мой паспорт'],
    kk: ['5 минуттық тест', 'Ауызша жаттығу', 'Паспортым'],
    uz: ['5 daqiqalik test', 'Og\'zaki mashq', 'Pasportim'],
    zh: ['5分钟快测', '口语练习', '查看护照'],
  },
};

