import { useCallback } from 'react';
import useAuth from '../context/useAuth';
import { apiRequest } from '../lib/apiClient';
import { useApiModule } from './useApiModule';
import { failed, type LiveResult } from './liveResult';

export interface Assignment {
  id: string;
  title: string;
  subject: string;
  due_date: string | null;
  notes: string;
  status: 'todo' | 'done';
}
export interface LearningProfile { grade: string; learning_style: string; focus: string }
interface DeskData {
  child: { id: string; name: string } | null;
  children: { user_id: string; display_name: string }[];
  assignments: Assignment[];
  profile: LearningProfile | null;
}

export const DESK_SUBJECTS = ['Math', 'Reading', 'Writing', 'Spelling', 'Science', 'Social Studies', 'Other'] as const;

// Digital Desk for one child: a child's own desk, or (for adults) the chosen child's.
// AI Tutor is deferred from this release; this hook keeps Assignments and the
// learning profile only. Tutor history/endpoints are intentionally not called here.
export default function useDesk(childId: string | null, enabled: boolean) {
  const { csrfToken } = useAuth();
  const api = useApiModule<DeskData>(
    childId ? `/api/family/desk?child=${encodeURIComponent(childId)}` : '/api/family/desk',
    { child: null, children: [], assignments: [], profile: null },
    enabled
  );
  const { reload } = api;
  const cid = api.data.child?.id ?? '';

  const del = useCallback(
    async (path: string, fallback: string): Promise<LiveResult> => {
      const res = await apiRequest(path, { method: 'DELETE', csrfToken });
      if (!res.ok) return failed(res.data.message ?? fallback);
      await reload();
      return { ok: true };
    },
    [csrfToken, reload]
  );

  return {
    ...api.data,
    assignments: api.data.assignments ?? [],
    children: api.data.children ?? [],
    error: api.error,
    addAssignment: (a: { title: string; subject: string; dueDate: string; notes: string }) =>
      api.post('/api/family/desk/assignments', { childId: cid, ...a }),
    setDone: (id: string, done: boolean) => api.post(`/api/family/desk/assignments/${id}/${done ? 'done' : 'todo'}`, {}),
    removeAssignment: (id: string) => del(`/api/family/desk/assignments/${id}`, 'Could not remove it.'),
    saveProfile: (p: { grade: string; learningStyle: string; focus: string }) =>
      api.post('/api/family/desk/profile', { childId: cid, ...p }),
  };
}
