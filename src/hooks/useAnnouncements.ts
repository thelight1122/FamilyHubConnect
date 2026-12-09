import { useEffect } from 'react';
import { useApiModule } from './useApiModule';
import { failed, type LiveResult } from './liveResult';

export interface AnnouncementChild { user_id: string; display_name: string; acked_at: string | null }
export interface Announcement {
  id: string;
  body: string;
  created_at: string;
  author_name: string;
  acked_by_me: boolean;
  children?: AnnouncementChild[]; // adults only: which children have confirmed
}

// Family Announcements: adults post, everyone sees them on Home until an adult
// clears them, and a child confirms each one before leaving Home. Polls so a
// new announcement reaches a child already using the app.
export default function useAnnouncements(enabled: boolean) {
  const api = useApiModule<{ announcements: Announcement[] }>('/api/family/announcements', { announcements: [] }, enabled);
  const { active, reload } = api;

  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setInterval(() => { void reload(); }, 60000);
    return () => window.clearInterval(timer);
  }, [active, reload]);

  const announcements = api.data.announcements ?? [];
  return {
    announcements,
    unconfirmed: announcements.filter((a) => !a.acked_by_me),
    error: api.error,
    reload,
    send: async (body: string): Promise<LiveResult> => {
      if (!body.trim()) return failed('Write the announcement first.');
      return api.post('/api/family/announcements', { body: body.trim() });
    },
    confirm: (id: string) => api.post(`/api/family/announcements/${id}/ack`, {}),
    clear: (id: string) => api.post(`/api/family/announcements/${id}/clear`, {}),
  };
}
