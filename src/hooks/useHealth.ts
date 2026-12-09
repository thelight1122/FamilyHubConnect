import useAuth from '../context/useAuth';
import { apiRequest } from '../lib/apiClient';
import type { HealthExport, HealthImportRow } from '../lib/healthFiles';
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
export interface HealthImportResult {
  events: number;
  medications: number;
  skipped: { row: number; reason: string }[];
}

export default function useHealth(familyId: string | undefined) {
  const { csrfToken } = useAuth();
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
    // A person's whole record, for CSV or the printable report.
    exportRecord: async (memberId: string): Promise<{ ok: true; data: HealthExport } | { ok: false; message: string }> => {
      const res = await apiRequest<HealthExport>(`/api/family/health/export?member=${encodeURIComponent(memberId)}`);
      return res.ok ? { ok: true, data: res.data } : { ok: false, message: res.data.message ?? 'Could not export.' };
    },
    importRows: async (
      memberId: string,
      rows: HealthImportRow[]
    ): Promise<{ ok: true; result: HealthImportResult } | { ok: false; message: string }> => {
      const res = await apiRequest<HealthImportResult>('/api/family/health/import', {
        method: 'POST',
        body: { memberId, rows },
        csrfToken,
      });
      if (!res.ok) return { ok: false, message: res.data.message ?? 'Could not import.' };
      await api.reload();
      return { ok: true, result: res.data };
    },
  };
}
