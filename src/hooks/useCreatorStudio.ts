import useAuth from '../context/useAuth';
import { notAvailable } from './liveResult';

interface Post { id: string; author_id: string; kind: string; caption: string | null; media_path: string | null; duration_seconds: number | null; created_at: string }
interface PollOption { id: string; post_id: string; label: string; position: number }
interface PollVote { post_id: string; option_id: string; voter_id: string }
interface PostLike { post_id: string; user_id: string }

// The PHP API has no Creator Studio endpoint or media storage yet, so the
// page runs as a prototype.
export default function useCreatorStudio(familyId: string | undefined) {
  void familyId;
  const { currentUser } = useAuth();
  return {
    posts: [] as Post[],
    options: [] as PollOption[],
    votes: [] as PollVote[],
    likes: [] as PostLike[],
    live: false,
    error: null as string | null,
    userId: currentUser?.id ?? null,
    publishMedia: notAvailable,
    publishPoll: notAvailable,
    vote: notAvailable,
    toggleLike: notAvailable,
  };
}
