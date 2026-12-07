import { describe, expect, it } from 'vitest';

import en from '@/lib/i18n/en.json';
import kk from '@/lib/i18n/kk.json';
import ru from '@/lib/i18n/ru.json';
import uz from '@/lib/i18n/uz.json';
import zh from '@/lib/i18n/zh.json';
import { PIPELINE_STATE_LABEL_KEYS, resolvePipelineBadgeLabel } from '@/lib/session-nav-badges';

/**
 * KAZI-1584 B: CV, job and interview copy is gone from the web app (kazispace-ui D58).
 * The one career string kept is `spaces.templateJobSprint`, the title of a user's own
 * archived job sprint space (Owen 2026-12-07).
 */
const LOCALES: Record<string, unknown> = { en, zh, ru, kk, uz };

const REMOVED = [
  'sessionNav.pipelineCvBuilding',
  'sessionNav.pipelineInterviewActive',
  'profile.missingFields.career_goal',
  'profile.missingFields.target_role',
  'clinic.starter.caps.cv',
  'clinic.starter.caps.jobs',
  'clinic.starter.caps.interview',
  'clinic.starter.examples.cvOptimize',
  'clinic.starter.examples.cvOptimizeShort',
  'clinic.starter.examples.kzJobs',
  'clinic.starter.examples.kzJobsShort',
  'clinic.starter.examples.interviewPrep',
  'clinic.starter.examples.interviewPrepShort',
  'subscription.sprintTab',
  'mine.editProfileContent',
  'english.chatWelcome',
  'english.chatSubtitle',
  'english.chatPlaceholder',
  'english.onboarding'
];

function lookup(tree: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>(
    (node, key) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[key] : undefined),
    tree
  );
}

describe('KAZI-1584 B: retired career copy', () => {
  for (const [locale, tree] of Object.entries(LOCALES)) {
    it(`${locale}: has none of the removed keys`, () => {
      expect(REMOVED.filter((key) => lookup(tree, key) !== undefined)).toEqual([]);
    });
  }

  it('keeps the archived job sprint title', () => {
    expect(lookup(en, 'spaces.templateJobSprint')).toBe('Job sprint');
  });

  it('maps no pipeline state to a CV or interview label', () => {
    const labels = new Set<string>(Object.values(PIPELINE_STATE_LABEL_KEYS));
    expect(labels.has('pipelineCvBuilding')).toBe(false);
    expect(labels.has('pipelineInterviewActive')).toBe(false);
  });

  it('shows an old CV or interview session as "in progress"', () => {
    const t = (key: string) => key;
    for (const state of ['collecting', 'polish', 'answering', 'role_intake']) {
      expect(resolvePipelineBadgeLabel(state, t as never)).toBe('badgeInProgress');
    }
  });
});
