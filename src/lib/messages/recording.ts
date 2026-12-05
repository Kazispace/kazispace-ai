/**
 * A post's recording (messages.md, Writing a post): one, recorded in the app, up to 60 seconds; the app stops
 * at 60. It is uploaded when the recording ends and deleted when removed or discarded, as a picture is. The
 * server checks the type and the size, not the length, so the app offers only its own recorder and no way to
 * pick an audio file.
 */
import { POST_RECORDING_MAX_SECONDS, deleteScreenshot, uploadScreenshot } from '@/lib/messages/api';

export interface Recording {
  state: 'idle' | 'recording' | 'uploading' | 'done' | 'failed';
  /** Whole seconds recorded so far. */
  seconds: number;
  /** A local address to play the recording back, once there is one. */
  preview: string;
  /** Set once uploaded. */
  fileId: string | null;
  /** The microphone could not be used, or the recording could not be made. */
  refused: boolean;
}

export const NO_RECORDING: Recording = { state: 'idle', seconds: 0, preview: '', fileId: null, refused: false };

/** Kept well under the server's 2 MB for 60 seconds. */
const BITS_PER_SECOND = 64_000;

/** The type this browser records in that the server takes, or null: then no recorder is offered. */
export function recordingType(): string | null {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return null;
  return ['audio/webm', 'audio/ogg'].find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
}

export interface Recorder {
  start: () => Promise<void>;
  stop: () => void;
  /** Uploads again what was recorded, after a failed upload. */
  retry: () => void;
  /** Removes the recording; deletes its file if it was uploaded. */
  remove: () => void;
  /** The post was sent: forget the recording without deleting it. */
  sent: () => void;
}

export function createRecorder(get: () => Recording, set: (next: Recording) => void): Recorder {
  let media: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let file: File | null = null;
  /** Bumped when the recording is removed, so that an upload on its way knows it is no longer wanted. */
  let take = 0;

  const release = () => {
    if (timer) clearInterval(timer);
    timer = null;
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    media = null;
  };
  const revoke = () => {
    const { preview } = get();
    if (preview && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(preview);
  };

  const upload = async () => {
    if (!file) return;
    const mine = take;
    set({ ...get(), state: 'uploading', refused: false });
    const res = await uploadScreenshot(file);
    const fileId = res.success && res.data?.file_id ? res.data.file_id : null;
    if (mine !== take) {
      // Removed while it was uploading: it was never sent, so it goes.
      if (fileId) void deleteScreenshot(fileId);
      return;
    }
    set({ ...get(), state: fileId ? 'done' : 'failed', fileId });
  };

  return {
    start: async () => {
      const type = recordingType();
      if (!type || get().state !== 'idle') return;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        set({ ...NO_RECORDING, refused: true });
        return;
      }
      const mine = ++take;
      const chunks: Blob[] = [];
      media = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: BITS_PER_SECOND });
      media.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      media.onstop = () => {
        release();
        if (mine !== take) return;
        const blob = new Blob(chunks, { type });
        if (blob.size === 0) {
          set({ ...NO_RECORDING, refused: true });
          return;
        }
        file = new File([blob], `recording.${type === 'audio/ogg' ? 'ogg' : 'webm'}`, { type });
        const preview = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : '';
        set({ ...get(), preview });
        void upload();
      };
      set({ ...NO_RECORDING, state: 'recording' });
      media.start();
      timer = setInterval(() => {
        const seconds = get().seconds + 1;
        set({ ...get(), seconds });
        // The app stops at 60.
        if (seconds >= POST_RECORDING_MAX_SECONDS && media?.state === 'recording') media.stop();
      }, 1000);
    },
    stop: () => {
      if (media?.state === 'recording') media.stop();
    },
    retry: () => {
      if (get().state === 'failed') void upload();
    },
    remove: () => {
      take += 1;
      const { fileId } = get();
      if (media?.state === 'recording') media.stop();
      release();
      revoke();
      file = null;
      set(NO_RECORDING);
      if (fileId) void deleteScreenshot(fileId);
    },
    sent: () => {
      take += 1;
      release();
      revoke();
      file = null;
      set(NO_RECORDING);
    },
  };
}
