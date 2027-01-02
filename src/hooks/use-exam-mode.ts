'use client';

import { useCallback, useEffect, useState } from 'react';

import { EXAM_MODE_EVENT, EXAM_MODES, readExamMode, writeExamMode, type ExamMode } from '@/lib/exam-mode';
import { useUIStore } from '@/lib/store';

/**
 * Exam's Chat / Form mode (kazispace-ui Exam 0.2, D36, D38). Chat on the server and on first
 * paint, then the mode used last, read after mount so server and client agree. Studio's Get
 * started text (an `exam` composer insert) brings Exam back to Chat, so the composer that takes
 * the text is the one on screen. A mode written elsewhere while this is mounted is followed (KAZI-1800).
 */
export function useExamMode(): [ExamMode, (mode: ExamMode) => void] {
  const [mode, setMode] = useState<ExamMode>('chat');
  useEffect(() => setMode(readExamMode()), []);
  // KAZI-1800: follow a mode set elsewhere while this stays mounted (「我的记忆」's 等级速炼 row, "See your level").
  useEffect(() => {
    const follow = (e: Event) => {
      const next = (e as CustomEvent<unknown>).detail;
      if ((EXAM_MODES as readonly unknown[]).includes(next)) setMode(next as ExamMode);
    };
    window.addEventListener(EXAM_MODE_EVENT, follow);
    return () => window.removeEventListener(EXAM_MODE_EVENT, follow);
  }, []);
  const examInsertPending = useUIStore((s) => s.composerInsert?.target === 'exam');
  useEffect(() => {
    if (!examInsertPending) return;
    setMode('chat');
    writeExamMode('chat');
  }, [examInsertPending]);
  const choose = useCallback((next: ExamMode) => {
    setMode(next);
    writeExamMode(next);
  }, []);
  return [mode, choose];
}
