import { useApiModule } from './useApiModule';
import useAuth from '../context/useAuth';

export type TimelineKind = 'achievement' | 'memory' | 'journal' | 'milestone';

export interface NewTimelineEntry {
  kind: TimelineKind;
  title: string;
  body: string;
  occurredOn: string;
  isPrivate: boolean;
  photo: File | null;
}

// Private entries come back only for their author (the API decides).
// Photos are not stored yet: the PHP API has no media storage.
export default function useTimeline(familyId: string | undefined) {
  const { currentUser } = useAuth();
  const api = useApiModule<{ entries: Record<string, unknown>[] }>('/api/family/timeline', { entries: [] }, Boolean(familyId));

  const addEntry = (entry: NewTimelineEntry) =>
    api.post('/api/family/timeline', {
      kind: entry.kind,
      title: entry.title.trim(),
      body: entry.body.trim(),
      occurredOn: entry.occurredOn,
      isPrivate: entry.isPrivate,
    });

  return {
    entries: api.data.entries ?? [],
    live: api.active,
    error: api.error,
    userId: currentUser?.id ?? null,
    addEntry,
  };
}
