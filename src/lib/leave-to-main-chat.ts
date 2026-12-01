import { getActiveAgent } from '@/lib/agent-api';
import { isDedicatedHubAgent } from '@/lib/agent-transition/surfaces';
import { deactivateToClinic } from '@/lib/deactivate-to-clinic';
import { leaveDedicatedHubForClinic } from '@/lib/leave-dedicated-hub';
import { useAgentStore } from '@/lib/store';

/**
 * Studio's Get started tap (KAZI-1155, kazispace-ui Studio "Always the main
 * chat"): make sure the main chat is what opens, leaving a current specialist
 * the way "Back to Clinic" does.
 *
 * - The English tutor (a dedicated hub): Clinic already opens the main chat
 *   while it is current, so this is navigation only. Its server session stays
 *   open and can be resumed (navigation pattern, "Returning to the main chat";
 *   ADR-005).
 * - Any other specialist is left on the server first, best effort (a failed
 *   exit still opens Chat). ❌ Former: the mock interview and the CV builder
 *   were navigation only too, to be resumed later; KAZI-1564 retired them, so
 *   a session of theirs can no longer be resumed and is left like the rest.
 */
export async function leaveToMainChat(locale: string): Promise<void> {
  let agentId = useAgentStore.getState().activeAgentId ?? null;
  if (!agentId) {
    const active = await getActiveAgent();
    agentId = active.data?.active_agent ?? null;
  }
  if (!agentId || isDedicatedHubAgent(agentId)) {
    leaveDedicatedHubForClinic();
    return;
  }
  await deactivateToClinic(locale, { agentId, bestEffort: true });
}
