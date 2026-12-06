import useLiveQuery from './useLiveQuery';
import { useApiModule } from './useApiModule';
import useAuth from '../context/useAuth';
import { isSupportedFamilyPhoto, saveFamilyMedia } from '../lib/media';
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

// Private entries come back only for their author (the database decides).
export default function useTimeline(familyId: string | undefined) {
  const { currentUser } = useAuth();
  const api = useApiModule<{ entries: Record<string, unknown>[] }>('/api/family/timeline', { entries: [] }, Boolean(familyId));
  const query = useLiveQuery(api.active ? undefined : familyId, [], (db, fid) =>
    db
      .from('timeline_entries')
      .select('id, author_id, kind, title, body, occurred_on, visibility, photo_path, created_at')
      .eq('family_id', fid)
      .order('occurred_on', { ascending: false })
      .order('created_at', { ascending: false })
      .then(({ data, error }) => ({ data: data ?? [], error }))
  );

  const addEntry = async (entry: NewTimelineEntry) => {
    if (api.active) {
      return api.post('/api/family/timeline', {
        kind: entry.kind,
        title: entry.title.trim(),
        body: entry.body.trim(),
        occurredOn: entry.occurredOn,
        isPrivate: entry.isPrivate,
      });
    }
    const photo = entry.kind === 'memory' && !entry.isPrivate ? entry.photo : null;
    if (photo && !isSupportedFamilyPhoto(photo)) {
      return failed('That file type is not supported. Choose a JPEG, PNG, WebP, or GIF photo.');
    }
    return query.write((db, fid, uid) => {
      const insert = (path: string | null) => db.from('timeline_entries').insert({
        family_id: fid,
        author_id: uid,
        kind: entry.kind,
        title: entry.title.trim(),
        body: entry.body.trim(),
        occurred_on: entry.occurredOn || undefined,
        visibility: entry.isPrivate ? 'private' : 'family',
        photo_path: path,
      });
      if (!photo) return insert(null);
      return saveFamilyMedia(fid, photo, insert, async (path) => {
        const { data } = await db.from('timeline_entries').select('id')
          .eq('family_id', fid).eq('author_id', uid).eq('photo_path', path).limit(1).maybeSingle();
        return Boolean(data);
      });
    });
  };

  if (api.active) {
    return {
      entries: api.data.entries ?? [],
      live: true,
      error: api.error,
      userId: currentUser?.id ?? null,
      addEntry,
    };
  }

  return { entries: query.data, live: query.live, error: query.error, userId: query.userId, addEntry };
}
