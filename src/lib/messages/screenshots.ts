/**
 * Screenshots for feedback (messages.md, Writing feedback): uploaded when picked, one request each; a file
 * of another type or over 5 MB is refused by the app before uploading; a screenshot that is removed, or
 * discarded with the form, is deleted when it was uploaded here and never sent. A delete that fails is not
 * shown and not retried.
 *
 * The list lives wherever its owner keeps it (the form's in the feedback store, so that it survives a visit
 * to an answer; a reply's in the conversation screen), so this works over a getter and a setter.
 */
import {
  FEEDBACK_SCREENSHOTS_MAX,
  FEEDBACK_SCREENSHOT_MAX_MB,
  FEEDBACK_SCREENSHOT_TYPES,
  deleteScreenshot,
  uploadScreenshot,
} from '@/lib/messages/api';

export interface Screenshot {
  key: string;
  file: File;
  /** A local preview address, or '' where the browser cannot make one. */
  preview: string;
  state: 'uploading' | 'done' | 'failed';
  /** Set once uploaded. */
  fileId: string | null;
}

export interface ScreenshotList {
  /** Adds what fits, and answers false when a file was refused (wrong type, too large, or over the limit). */
  add: (files: File[]) => boolean;
  retry: (key: string) => void;
  /** Removes one; deletes its file if it was uploaded. */
  remove: (key: string) => void;
  /** Removes all, deleting what was uploaded: the form was discarded. */
  discard: () => void;
  /** Empties the list without deleting anything: these were sent. */
  sent: () => void;
}

let nextKey = 0;

function previewOf(file: File): string {
  return typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : '';
}
function release(shot: Screenshot): void {
  if (shot.preview && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(shot.preview);
}

export function screenshotIds(list: readonly Screenshot[]): string[] {
  return list.flatMap((s) => (s.state === 'done' && s.fileId ? [s.fileId] : []));
}
export function screenshotsUploading(list: readonly Screenshot[]): boolean {
  return list.some((s) => s.state === 'uploading');
}

export function screenshotList(
  get: () => readonly Screenshot[],
  set: (update: (list: readonly Screenshot[]) => readonly Screenshot[]) => void
): ScreenshotList {
  const patch = (key: string, change: Partial<Screenshot>) =>
    set((list) => list.map((s) => (s.key === key ? { ...s, ...change } : s)));

  const upload = async (shot: Screenshot) => {
    const res = await uploadScreenshot(shot.file);
    const fileId = res.success && res.data?.file_id ? res.data.file_id : null;
    if (!get().some((s) => s.key === shot.key)) {
      // Removed while it was uploading: it was never sent, so it goes.
      if (fileId) void deleteScreenshot(fileId);
      return;
    }
    patch(shot.key, fileId ? { state: 'done', fileId } : { state: 'failed' });
  };

  return {
    add: (files) => {
      let refused = false;
      const room = FEEDBACK_SCREENSHOTS_MAX - get().length;
      const taken: Screenshot[] = [];
      for (const file of files) {
        const fits = FEEDBACK_SCREENSHOT_TYPES.includes(file.type) && file.size <= FEEDBACK_SCREENSHOT_MAX_MB * 1024 * 1024;
        if (!fits || taken.length >= room) {
          refused = true;
          continue;
        }
        taken.push({ key: `shot-${++nextKey}`, file, preview: previewOf(file), state: 'uploading', fileId: null });
      }
      if (taken.length) {
        set((list) => [...list, ...taken]);
        for (const shot of taken) void upload(shot);
      }
      return !refused;
    },
    retry: (key) => {
      const shot = get().find((s) => s.key === key);
      if (!shot || shot.state !== 'failed') return;
      patch(key, { state: 'uploading' });
      void upload(shot);
    },
    remove: (key) => {
      const shot = get().find((s) => s.key === key);
      if (!shot) return;
      set((list) => list.filter((s) => s.key !== key));
      release(shot);
      if (shot.fileId) void deleteScreenshot(shot.fileId);
    },
    discard: () => {
      const list = get();
      set(() => []);
      for (const shot of list) {
        release(shot);
        if (shot.fileId) void deleteScreenshot(shot.fileId);
      }
    },
    sent: () => {
      const list = get();
      set(() => []);
      list.forEach(release);
    },
  };
}
