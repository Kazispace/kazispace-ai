import { ActivityHeartbeat } from '@/components/activity/activity-heartbeat';
import { AgePrompt } from '@/components/age/age-prompt';
import { MessagesSummarySync } from '@/components/messages/messages-summary-sync';
import { SessionNavShell } from '@/components/session-nav';
import { SpaceWorkspaceKeepAlive } from '@/components/spaces/space-workspace-keep-alive';

export default function WorkspaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { locale: string };
}) {
  return (
    <SessionNavShell locale={params.locale}>
      <SpaceWorkspaceKeepAlive locale={params.locale}>
        {children}
      </SpaceWorkspaceKeepAlive>
      {/* KAZI-1436: asks once for the birth year-month while /me says needs_age. */}
      <AgePrompt />
      {/* KAZI-1603: the unread summary behind the Messages dot (kazispace-ui messages.md, Data). */}
      <MessagesSummarySync />
      {/* KAZI-1836: the usage-time heartbeat (unified user system §7.6). */}
      <ActivityHeartbeat />
    </SessionNavShell>
  );
}
