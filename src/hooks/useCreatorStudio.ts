import useAuth from '../context/useAuth';
import { apiRequest } from '../lib/apiClient';
import { isSupportedFamilyPhoto } from '../lib/media';
import { useApiModule } from './useApiModule';
import { failed, type LiveResult } from './liveResult';

interface Post { id: string; author_id: string; kind: string; caption: string | null; media_path: string | null; duration_seconds: number | null; created_at: string }
interface PollOption { id: string; post_id: string; label: string; position: number }
interface PollVote { post_id: string; option_id: string; voter_id: string }
interface PostLike { post_id: string; user_id: string }
type StudioData = { posts: Post[]; options: PollOption[]; votes: PollVote[]; likes: PostLike[] };

const empty: StudioData = { posts: [], options: [], votes: [], likes: [] };

// Creator Studio on the PHP API. Photos and voice memos are uploaded to the
// API's private media storage; only members of the family can open them.
export default function useCreatorStudio(familyId: string | undefined) {
  const { currentUser, csrfToken } = useAuth();
  const userId = currentUser?.id ?? null;
  const api = useApiModule<StudioData>('/api/family/creator', empty, Boolean(familyId && userId));

  const publishMedia = async (kind: 'photo' | 'voice', file: Blob, caption: string, durationSeconds: number | null): Promise<LiveResult> => {
    if (!api.active) return failed('Sign in to a live family first.');
    if (kind === 'photo' && !isSupportedFamilyPhoto(file)) {
      return failed('That file type is not supported. Choose a JPEG, PNG, WebP, or GIF photo.');
    }
    const form = new FormData();
    form.append('kind', kind);
    form.append('caption', caption.trim());
    if (durationSeconds !== null) form.append('durationSeconds', String(durationSeconds));
    form.append('file', file, kind === 'photo' ? 'photo' : 'voice-memo');
    const res = await apiRequest('/api/family/creator/media', { method: 'POST', body: form, csrfToken });
    if (!res.ok) return failed(res.data.message ?? (res.status === 413 ? 'That file is too large.' : 'Could not upload.'));
    await api.reload();
    return { ok: true };
  };

  const publishPoll = async (question: string, options: string[]): Promise<LiveResult> => {
    const labels = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim()) return failed('Ask a question.');
    if (labels.length < 2) return failed('Give at least two options.');
    return api.post('/api/family/creator/polls', { question: question.trim(), options: labels });
  };

  return {
    posts: api.data.posts ?? [],
    options: api.data.options ?? [],
    votes: api.data.votes ?? [],
    likes: api.data.likes ?? [],
    live: api.active,
    error: api.error,
    userId,
    publishMedia,
    publishPoll,
    vote: (postId: string, optionId: string) => api.post(`/api/family/creator/posts/${postId}/vote`, { optionId }),
    // `liked` is whether the post is liked now; the call flips it.
    toggleLike: (postId: string, liked: boolean) => api.post(`/api/family/creator/posts/${postId}/like`, { liked: !liked }),
  };
}
