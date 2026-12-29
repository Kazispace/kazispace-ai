/**
 * My memory (KAZI-1792; kazispace-ui my-memory.md). Shapes from the client contract 2.24.0:
 * `MemoryEntryOut`, `MemoryListOut`, `MemorySettingsOut`, `MemoryDeleteOut`.
 */
export type MemoryStatus = 'active' | 'superseded' | 'archived';

export interface MemoryEntry {
  id: string;
  text: string;
  category: string;
  attribute: string;
  status: MemoryStatus;
  updated_at: string;
}

export interface MemoryList {
  items: MemoryEntry[];
  next_cursor: string | null;
}

export interface MemorySettings {
  memory_enabled: boolean;
  /**
   * KAZI-1387 (my-memory.md 0.7): Live Room remembers the user's last session. Present only where the server offers
   * it; absent ⇒ the screen draws no second switch.
   */
  live_room_remember_last?: boolean;
}

export interface MemoryDelete {
  deleted: number;
}
