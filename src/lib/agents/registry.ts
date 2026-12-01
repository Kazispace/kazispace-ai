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

export const AGENT_REGISTRY: AgentRegistryEntry[] = [
  {
    agentId: 'job_search',
    emoji: '🎯',
    status: 'available',
    name: {
      en: 'Job Search Expert',
      ru: 'Эксперт по поиску работы',
      kk: 'Жұмыс іздеу сарапшысы',
      uz: 'Ish qidirish mutaxassisi',
      zh: '求职专家',
    },
    description: {
      en: 'Find roles that match your profile',
      ru: 'Найди идеальную позицию',
      kk: 'Сәйкес лауазымдарды табу',
      uz: 'Mos lavozimlarni topish',
      zh: '匹配你背景的岗位',
    },
    promptHint: {
      en: 'Tell me about your target role',
      ru: 'Расскажи о желаемой позиции',
      kk: 'Мақсатты лауазымыңыз туралы айтыңыз',
      uz: 'Maqsad lavozimingiz haqida ayting',
      zh: '说说你的目标岗位',
    },
  },
  {
    agentId: 'cv_builder',
    emoji: '📄',
    status: 'available',
    name: {
      en: 'CV Builder',
      ru: 'Конструктор резюме',
      kk: 'Түйіндеме құрастырушы',
      uz: 'Rezyume yaratuvchi',
      zh: '简历助手',
    },
    description: {
      en: 'Build and polish your resume with AI',
      ru: 'Создай и улучши резюме с ИИ',
      kk: 'ЖИ көмегімен түйіндеме жасау',
      uz: 'AI bilan rezyumeni yaratish',
      zh: '用 AI 打造专业简历',
    },
    promptHint: {
      en: 'Tell me about your experience or target role',
      ru: 'Расскажи об опыте или желаемой роли',
      kk: 'Тәжірибе немесе мақсатты рөл туралы айтыңыз',
      uz: 'Tajriba yoki maqsad rol haqida ayting',
      zh: '介绍你的经历或目标岗位',
    },
  },
  {
    agentId: 'mock_interview',
    emoji: '🎤',
    status: 'available',
    name: {
      en: 'Interview Coach',
      ru: 'Тренер по собеседованиям',
      kk: 'Сұхбат жаттықтырушысы',
      uz: 'Suhbat murabbiyi',
      zh: '面试教练',
    },
    description: {
      en: 'Practice interviews with AI feedback',
      ru: 'Пройди тренировочное собеседование',
      kk: 'ЖИ кері байланысымен жаттығу',
      uz: 'AI bilan mock suhbat',
      zh: 'AI 模拟面试与反馈',
    },
    promptHint: {
      en: 'Which role are you preparing for?',
      ru: 'Расскажи, на какую позицию готовишься',
      kk: 'Қай рөлге дайындалып жатырсыз?',
      uz: "Qaysi rolga tayyorgarlik ko'ryapsiz?",
      zh: '你在准备什么岗位的面试？',
    },
  },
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
  {
    agentId: 'career_sprint',
    emoji: '🏃',
    status: 'coming_soon',
    name: {
      en: 'Career Sprint',
      ru: 'Карьерный спринт',
      kk: 'Мансаптық спринт',
      uz: 'Karyera sprint',
      zh: '职业冲刺',
    },
    description: {
      en: '2-week structured career plan',
      ru: 'Системный план за 2 недели',
      kk: '2 аптадық жоспар',
      uz: '2 haftalik reja',
      zh: '两周结构化职业规划',
    },
    promptHint: {
      en: 'Coming soon',
      ru: 'Скоро',
      kk: 'Жақында',
      uz: 'Tez orada',
      zh: '即将上线',
    },
  },
];

/**
 * KAZI-1560: KaziSpace is now an English-learning partner. These agents stay in the registry
 * (old sessions, deep links and referrals still resolve), but no list in the UI offers them.
 */
export const RETIRED_CAREER_AGENT_IDS: ReadonlySet<string> = new Set([
  'job_search',
  'cv_builder',
  'mock_interview',
  'career_sprint',
]);

export function isListedAgent(agentId: string | null | undefined): boolean {
  return Boolean(agentId) && !RETIRED_CAREER_AGENT_IDS.has(agentId as string);
}

/** The agents the UI offers (welcome view, switcher, agent list). */
export const LISTED_AGENT_REGISTRY: AgentRegistryEntry[] = AGENT_REGISTRY.filter((agent) =>
  isListedAgent(agent.agentId)
);

export function getAgentLabel(
  agent: AgentRegistryEntry,
  locale: string,
  field: 'name' | 'description' | 'promptHint'
): string {
  const loc = locale as SupportedLocale;
  return agent[field][loc] ?? agent[field].en;
}

/**
 * Quick-reply chips shown in expert mode (UX §3.3). KAZI-1560: the job/CV/interview agents'
 * chips are gone with their entry points.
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

