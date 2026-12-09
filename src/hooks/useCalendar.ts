import { useCallback } from 'react';
import useAuth from '../context/useAuth';
import { apiRequest } from '../lib/apiClient';
import { useApiModule } from './useApiModule';
import { failed, type LiveResult } from './liveResult';

export interface CalendarEvent {
  id: string;
  source: 'family' | 'sports';
  title: string;
  notes: string;
  location: string;
  starts_at: string; // local "YYYY-MM-DDTHH:MM"
  ends_at: string | null;
  all_day: boolean;
  repeat: 'none' | 'weekly' | 'monthly';
  repeat_until: string | null;
  series_starts_at?: string;
  series_ends_at?: string | null;
  member_ids: string[];
  can_edit: boolean;
}

export interface CalendarEventInput {
  title: string;
  startsAt: string; // "YYYY-MM-DD" when allDay, else "YYYY-MM-DDTHH:MM"
  endsAt?: string | null;
  allDay: boolean;
  location: string;
  notes: string;
  repeat: 'none' | 'weekly' | 'monthly';
  repeatUntil?: string | null;
  memberIds: string[]; // empty means everyone
}

// The Family Calendar for the days from..to (YYYY-MM-DD, at most 62 days).
export default function useCalendar(from: string, to: string, enabled: boolean) {
  const { csrfToken } = useAuth();
  const api = useApiModule<{ events: CalendarEvent[] }>(`/api/family/calendar?from=${from}&to=${to}`, { events: [] }, enabled);
  const { reload } = api;

  const remove = useCallback(
    async (id: string): Promise<LiveResult> => {
      const res = await apiRequest(`/api/family/calendar/${id}`, { method: 'DELETE', csrfToken });
      if (!res.ok) return failed(res.data.message ?? 'Could not remove the event.');
      await reload();
      return { ok: true };
    },
    [csrfToken, reload]
  );

  return {
    events: api.data.events ?? [],
    error: api.error,
    live: api.active,
    reload,
    add: (input: CalendarEventInput) => api.post('/api/family/calendar', input),
    update: (id: string, input: CalendarEventInput) => api.post(`/api/family/calendar/${id}`, input),
    remove,
  };
}
