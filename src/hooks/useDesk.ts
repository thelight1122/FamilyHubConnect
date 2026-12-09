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
export interface TutorMessage {
  id: string;
  sender: 'child' | 'tutor';
  subject: string;
  content: string;
  helped: boolean | null;
  created_at: string;
}
export interface LearningProfile { grade: string; learning_style: string; focus: string }
export interface HelpArea { subject: string; questions: number; helped: number; confused: number }
interface DeskData {
  child: { id: string; name: string } | null;
  children: { user_id: string; display_name: string }[];
  assignments: Assignment[];
  messages: TutorMessage[];
  profile: LearningProfile | null;
  help: HelpArea[];
  ai_connected: boolean;
}

export const DESK_SUBJECTS = ['Math', 'Reading', 'Writing', 'Spelling', 'Science', 'Social Studies', 'Other'] as const;

// Digital Desk for one child: a child's own desk, or (for adults) the chosen child's.
export default function useDesk(childId: string | null, enabled: boolean) {
  const { csrfToken } = useAuth();
  const api = useApiModule<DeskData>(
    childId ? `/api/family/desk?child=${encodeURIComponent(childId)}` : '/api/family/desk',
    { child: null, children: [], assignments: [], messages: [], profile: null, help: [], ai_connected: false },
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

  const ask = useCallback(
    async (subject: string, message: string): Promise<LiveResult> => {
      const res = await apiRequest<{ text?: string }>('/api/family/desk/tutor', {
        method: 'POST',
        body: { childId: cid, subject, message },
        csrfToken,
      });
      if (!res.ok) return failed(res.data.message ?? 'The tutor did not answer.');
      await reload();
      return { ok: true };
    },
    [cid, csrfToken, reload]
  );

  return {
    ...api.data,
    assignments: api.data.assignments ?? [],
    messages: api.data.messages ?? [],
    help: api.data.help ?? [],
    children: api.data.children ?? [],
    aiConnected: Boolean(api.data.ai_connected),
    error: api.error,
    addAssignment: (a: { title: string; subject: string; dueDate: string; notes: string }) =>
      api.post('/api/family/desk/assignments', { childId: cid, ...a }),
    setDone: (id: string, done: boolean) => api.post(`/api/family/desk/assignments/${id}/${done ? 'done' : 'todo'}`, {}),
    removeAssignment: (id: string) => del(`/api/family/desk/assignments/${id}`, 'Could not remove it.'),
    saveProfile: (p: { grade: string; learningStyle: string; focus: string }) =>
      api.post('/api/family/desk/profile', { childId: cid, ...p }),
    ask,
    rate: (id: string, helped: boolean) => api.post(`/api/family/desk/tutor/${id}/feedback`, { helped }),
    clearHistory: () => del(`/api/family/desk/tutor?child=${encodeURIComponent(cid)}`, 'Could not clear the history.'),
  };
}
