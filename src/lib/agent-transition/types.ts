/** ❌ Former: also 'cv' and 'interview' (KAZI-1564 removed them). */
export type AgentSurfaceId = 'clinic' | 'english';

export interface NavigationPlan {
  shouldNavigate: boolean;
  href: string | null;
  targetSurface: AgentSurfaceId;
}

/** React hook context: current UI surface + cross-surface navigator (always replace). */
export interface AgentSwitchContext {
  fromSurface: AgentSurfaceId;
  navigate: (href: string) => void;
}
