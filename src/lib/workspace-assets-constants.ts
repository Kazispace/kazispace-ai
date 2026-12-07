// ❌ Former: `isWorkspaceAssetRailV2Enabled()` chose between the side panel's two hubs (NEXT_PUBLIC_WORKSPACE_ASSET_RAIL_V2).
// ✅ KAZI-1584 (D64): the side panel is gone, and the Studio page always used the asset hub.

/** Hub lists user-wide assets; do not pass space_id (Clinic + all Spaces). */
export const WORKSPACE_ASSET_HUB_SCOPE = 'user' as const;

/** BE POST /reindex not shipped in #301 — gate retry UI until follow-up lands. */
export function isWorkspaceAssetReindexEnabled(): boolean {
  return process.env.NEXT_PUBLIC_WORKSPACE_ASSET_REINDEX_ENABLED === 'true';
}
