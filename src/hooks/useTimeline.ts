import { useApiModule } from './useApiModule';
import useAuth from '../context/useAuth';
import { isSupportedFamilyPhoto } from '../lib/media';
import { failed } from './liveResult';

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
// A photo can go on a family memory; it is stored in the API's private media.
export default function useTimeline(familyId: string | undefined) {
  const { currentUser } = useAuth();
  const api = useApiModule<{ entries: Record<string, unknown>[] }>('/api/family/timeline', { entries: [] }, Boolean(familyId));

  const addEntry = (entry: NewTimelineEntry) => {
    const fields = {
      kind: entry.kind,
      title: entry.title.trim(),
      body: entry.body.trim(),
      occurredOn: entry.occurredOn,
    };
    if (entry.photo && entry.kind === 'memory' && !entry.isPrivate) {
      if (!isSupportedFamilyPhoto(entry.photo)) {
        return Promise.resolve(failed('That file type is not supported. Choose a JPEG, PNG, WebP, or GIF photo.'));
      }
      return api.postForm('/api/family/timeline', fields, entry.photo);
    }
    return api.post('/api/family/timeline', { ...fields, isPrivate: entry.isPrivate });
  };

  return {
    entries: api.data.entries ?? [],
    live: api.active,
    error: api.error,
    userId: currentUser?.id ?? null,
    addEntry,
  };
}
