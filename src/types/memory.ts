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
}

export interface MemoryDelete {
  deleted: number;
}
