import { notAvailable } from './liveResult';

export type Door = 'support' | 'accountability';
type Account = { user_id: string; body: string; created_at: string };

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
// The PHP API has no endpoint for them yet, so the page runs as a prototype.
export default function useAccountability(familyId: string | undefined) {
  void familyId;
  return {
    sessions: [] as AccountabilitySession[],
    live: false,
    error: null as string | null,
    openSession: notAvailable,
    giveAccount: notAvailable,
    closeSession: notAvailable,
    reload: async () => {},
  };
}
