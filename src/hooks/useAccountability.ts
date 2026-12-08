import useAuth from '../context/useAuth';
import { useApiModule } from './useApiModule';
import { failed, type LiveResult } from './liveResult';

export type Door = 'support' | 'accountability';
type Account = { user_id: string; body: string; created_at: string };

type SessionRow = {
  id: string;
  door: Door;
  topic: string;
  status: string;
  opened_at: string;
  closed_at: string | null;
  common_ground: string | null;
  participant_ids: string[];
  everyone_heard: boolean;
  accounts: Account[];
};

export interface AccountabilitySession {
  id: string;
  door: Door;
  topic: string;
  status: string;
  opened_at: string;
  closed_at: string | null;
  common_ground: string | null;
  participantIds: string[];
  accounts: Account[];
  isParticipant: boolean;
  myAccount: Account | null;
  everyoneHeard: boolean;
}

// Accountability sessions (docs/SPEC-ACCOUNTABILITY-REFRAME-2026-09-18.md).
// The API decides what a person can read: their own account always, everyone's
// once all participants have been heard.
export default function useAccountability(familyId: string | undefined) {
  const { currentUser } = useAuth();
  const userId = currentUser?.id ?? null;
  const api = useApiModule<{ sessions: SessionRow[] }>('/api/family/accountability', { sessions: [] }, Boolean(familyId && userId));

  const sessions: AccountabilitySession[] = (api.data.sessions ?? []).map(({ participant_ids, everyone_heard, ...s }) => ({
    ...s,
    participantIds: participant_ids ?? [],
    isParticipant: (participant_ids ?? []).includes(userId ?? ''),
    myAccount: s.accounts.find((a) => a.user_id === userId) ?? null,
    everyoneHeard: Boolean(everyone_heard),
  }));

  return {
    sessions,
    live: api.active,
    error: api.error,
    openSession: async ({ door, topic, participantIds }: { door: Door; topic: string; participantIds: string[] }): Promise<LiveResult> => {
      if (!topic.trim()) return failed('Say what the question is about.');
      return api.post('/api/family/accountability', { door, topic: topic.trim(), participantIds });
    },
    giveAccount: (sessionId: string, body: string) =>
      api.post(`/api/family/accountability/${sessionId}/account`, { body: body.trim() }),
    closeSession: (sessionId: string, commonGround: string) =>
      api.post(`/api/family/accountability/${sessionId}/close`, { commonGround: commonGround.trim() }),
    reload: api.reload,
  };
}
