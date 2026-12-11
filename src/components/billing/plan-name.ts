import type { PlanOut } from '@/lib/billing/checkout';

/** The copy key under `plans` for a plan's name: `family.<family>` for a subscription, `pack.name` for a pack. */
export function planNameKey(plan: Pick<PlanOut, 'kind' | 'family'>): string {
  return plan.kind === 'pack' || plan.family === 'pack' ? 'pack.name' : `family.${plan.family}`;
}
