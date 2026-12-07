import { useApiModule } from './useApiModule';

interface Value { id: string; title: string; description: string | null; position: number }
interface Rule { id: string; body: string; position: number }
interface Amendment { id: string; proposed_by: string; proposal: string; rationale: string | null; status: string; created_at: string }

export default function useConstitution(familyId: string | undefined) {
  const api = useApiModule<{ mission: string; values: Value[]; rules: Rule[]; amendments: Amendment[] }>(
    '/api/family/constitution',
    { mission: '', values: [], rules: [], amendments: [] },
    Boolean(familyId)
  );

  return {
    mission: api.data.mission ?? '',
    values: api.data.values ?? [],
    rules: api.data.rules ?? [],
    amendments: api.data.amendments ?? [],
    signatures: [] as { user_id: string; signed_at: string }[],
    live: api.active,
    error: api.error,
    hasSigned: false,
    saveMission: (mission: string) => api.post('/api/family/constitution/mission', { mission }),
    addValue: (title: string) => api.post('/api/family/constitution/value', { title }),
    addRule: (body: string) => api.post('/api/family/constitution/rule', { body }),
    proposeAmendment: (details: { proposal: string; rationale: string }) =>
      api.post('/api/family/constitution/amendment', details),
    decideAmendment: async (id: string, adopt: boolean) => {
      void id; void adopt;
      return { ok: true as const };
    },
    sign: async () => ({ ok: true as const }),
  };
}
