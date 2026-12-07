import { useApiModule } from './useApiModule';

export const HEALTH_EVENT_TYPES = ['Illness', 'Injury', 'Doctor Visit', 'Medication Change', 'Other'] as const;
export type HealthEventType = (typeof HEALTH_EVENT_TYPES)[number];

export interface HealthLog {
  id: string;
  member_id: string;
  kind: string;
  event_type?: string;
  note: string | null;
  logged_at: string;
}

export interface Medication {
  id: string;
  member_id: string;
  name: string;
  dose: string | null;
  schedule: string | null;
  active: boolean;
}

// The API returns only what this person may see.
export default function useHealth(familyId: string | undefined) {
  const api = useApiModule<{ logs: HealthLog[]; medications: Medication[] }>(
    '/api/family/health',
    { logs: [], medications: [] },
    Boolean(familyId)
  );

  return {
    logs: (api.data.logs ?? []).map((l) => ({ ...l, kind: l.event_type ?? l.kind })),
    medications: api.data.medications ?? [],
    live: api.active,
    error: api.error,
    logEvent: (memberId: string, kind: HealthEventType, note: string) =>
      api.post('/api/family/health/log', { memberId, eventType: kind, note }),
    addMedication: (memberId: string, name: string, dose: string, schedule: string) =>
      api.post('/api/family/health/medication', { memberId, name, dose, schedule }),
  };
}
