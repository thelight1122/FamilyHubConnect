import { useApiModule } from './useApiModule';
import useAuth from '../context/useAuth';
import { failed, notAvailable } from './liveResult';
import { isSupportedFamilyPhoto } from '../lib/media';

export type EventKind = 'game' | 'practice' | 'other';

interface Team { id: string; name: string; league: string | null; record: string | null }
interface TeamEvent { id: string; team_id: string; kind: string; title: string; starts_at: string; location: string | null }
interface TeamContact { id: string; team_id: string; name: string; role: string | null; phone: string | null; email: string | null }
interface ChecklistItem { id: string; team_id: string; label: string; critical: boolean; packed: boolean }
interface TeamMessage { id: string; team_id: string; author_id: string | null; sender_id?: string; body: string; attachment_path?: string | null; created_at: string }

// Checklist items and contacts have no API endpoint yet. Chat photos go to the API's private media.
export default function useSports(familyId: string | undefined) {
  const { currentUser } = useAuth();
  const api = useApiModule<{ teams: Team[]; events: TeamEvent[]; contacts: TeamContact[]; checklist: ChecklistItem[]; messages: TeamMessage[] }>(
    '/api/family/sports',
    { teams: [], events: [], contacts: [], checklist: [], messages: [] },
    Boolean(familyId)
  );

  return {
    teams: api.data.teams ?? [],
    events: api.data.events ?? [],
    contacts: api.data.contacts ?? [],
    checklist: api.data.checklist ?? [],
    messages: (api.data.messages ?? []).map((m) => ({ ...m, author_id: m.sender_id ?? m.author_id })),
    live: api.active,
    error: api.error,
    userId: currentUser?.id ?? null,
    addTeam: (name: string, league: string) => api.post('/api/family/sports/team', { name, league }),
    addEvent: (teamId: string, kind: EventKind, title: string, when: string, location: string) =>
      api.post('/api/family/sports/event', { teamId, kind, title, when, location }),
    addContact: notAvailable,
    addChecklistItem: notAvailable,
    setPacked: notAvailable,
    sendMessage: (teamId: string, body: string, attachment: File | null = null) =>
      attachment
        ? isSupportedFamilyPhoto(attachment)
          ? api.postForm('/api/family/sports/message', { teamId, body: body.trim() }, attachment)
          : Promise.resolve(failed('That file type is not supported. Choose a JPEG, PNG, WebP, or GIF photo.'))
        : api.post('/api/family/sports/message', { teamId, body }),
  };
}
