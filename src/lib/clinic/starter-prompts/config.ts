/**
 * Clinic Starter Prompts — independent static config (KAZI-258 / PRD §3.4).
 * KAZI-1560: ask / grammar / speaking / writing, with English-practice examples.
 * Do **not** reuse blank_conversation Space config.
 */

import type { SpaceStarterConfig } from '@/lib/spaces/starter-prompts/types';
import { resolveStarterCollapsed } from '@/lib/spaces/starter-prompts/config';

/**
 * Honest capability tags for analytics / future routing — Clinic-reachable only.
 * ❌ Former: cv_builder / job_search / mock_interview. ✅ KAZI-1560: KaziSpace is an English-learning
 * partner; every starter goes to the Clinic chat itself.
 */
export const CLINIC_STARTER_ALLOWLIST = ['generic_chat'] as const;

export type ClinicStarterCapabilityId =
  (typeof CLINIC_STARTER_ALLOWLIST)[number];

/**
 * i18n keys are under `clinic.starter.*` (next-intl namespace `clinic`).
 * labelKey etc. are relative to that namespace (no `starter.` prefix duplication
 * when calling useTranslations('clinic')).
 */
export const CLINIC_STARTER_CONFIG: SpaceStarterConfig = {
  enabled: true,
  capabilities: [
    {
      id: 'ask',
      labelKey: 'starter.caps.ask.label',
      insertTextKey: 'starter.caps.ask.insert',
      descriptionKey: 'starter.caps.ask.desc',
      capability_id: 'generic_chat',
      priority: 10,
    },
    {
      id: 'grammar',
      labelKey: 'starter.caps.grammar.label',
      insertTextKey: 'starter.caps.grammar.insert',
      descriptionKey: 'starter.caps.grammar.desc',
      capability_id: 'generic_chat',
      priority: 20,
    },
    {
      id: 'speaking',
      labelKey: 'starter.caps.speaking.label',
      insertTextKey: 'starter.caps.speaking.insert',
      descriptionKey: 'starter.caps.speaking.desc',
      capability_id: 'generic_chat',
      priority: 30,
    },
    {
      id: 'writing',
      labelKey: 'starter.caps.writing.label',
      insertTextKey: 'starter.caps.writing.insert',
      descriptionKey: 'starter.caps.writing.desc',
      capability_id: 'generic_chat',
      priority: 40,
    },
  ],
  examples: [
    {
      id: 'quickGrammar',
      promptKey: 'starter.examples.quickGrammar',
      shortLabelKey: 'starter.examples.quickGrammarShort',
      capability_id: 'generic_chat',
      priority: 10,
    },
    {
      id: 'speakingPart2',
      promptKey: 'starter.examples.speakingPart2',
      shortLabelKey: 'starter.examples.speakingPart2Short',
      capability_id: 'generic_chat',
      priority: 20,
    },
    {
      id: 'usefulWords',
      promptKey: 'starter.examples.usefulWords',
      shortLabelKey: 'starter.examples.usefulWordsShort',
      capability_id: 'generic_chat',
      priority: 30,
    },
  ],
};

function isRenderable(cfg: SpaceStarterConfig): boolean {
  return (
    cfg.enabled &&
    (cfg.capabilities.length > 0 || cfg.examples.length > 0)
  );
}

export function assertClinicStarterAllowlist(cfg: SpaceStarterConfig): void {
  const allow = new Set<string>(CLINIC_STARTER_ALLOWLIST);
  const ids = [
    ...cfg.capabilities.map((c) => c.capability_id),
    ...cfg.examples.map((e) => e.capability_id),
  ].filter((id): id is string => Boolean(id));

  for (const id of ids) {
    if (!allow.has(id)) {
      throw new Error(
        `[clinic-starter] capability_id "${id}" not in allowlist [${CLINIC_STARTER_ALLOWLIST.join(', ')}]`
      );
    }
  }

  for (const ex of cfg.examples) {
    if (!ex.shortLabelKey) {
      console.warn(
        `[clinic-starter] example "${ex.id}" missing shortLabelKey`
      );
    }
  }
}

export function resolveClinicStarterConfig(options?: {
  assertInDev?: boolean;
}): SpaceStarterConfig | null {
  if (!isRenderable(CLINIC_STARTER_CONFIG)) return null;

  const assertInDev =
    options?.assertInDev ?? process.env.NODE_ENV !== 'production';
  if (assertInDev) {
    assertClinicStarterAllowlist(CLINIC_STARTER_CONFIG);
  }

  return CLINIC_STARTER_CONFIG;
}

/** Phase B hard mutex; Phase B+ may type-filter or use length >= 3 (D12). */
export function shouldHideClinicStarterForNextActions(
  options: ReadonlyArray<unknown>
): boolean {
  return options.length > 0;
}

export function clinicStarterCollapseStorageKey(
  clinicSessionId: string
): string {
  const id = clinicSessionId.trim() || 'pending';
  return `ks.starter.clinic.${id}.collapsed`;
}

export function readClinicStarterCollapsed(
  clinicSessionId: string
): boolean | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(
      clinicStarterCollapseStorageKey(clinicSessionId)
    );
    if (raw === '1') return true;
    if (raw === '0') return false;
    return null;
  } catch {
    return null;
  }
}

export function writeClinicStarterCollapsed(
  clinicSessionId: string,
  collapsed: boolean
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      clinicStarterCollapseStorageKey(clinicSessionId),
      collapsed ? '1' : '0'
    );
  } catch {
    // ignore quota / private mode
  }
}

export { resolveStarterCollapsed };
