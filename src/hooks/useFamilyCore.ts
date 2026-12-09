import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useAuth from '../context/useAuth';
import { apiRequest } from '../lib/apiClient';
import { NOT_LIVE, failed, type LiveResult } from './liveResult';

type Family = { id: string; name: string; created_by: string; created_at: string };
type Member = {
  family_id: string;
  user_id: string;
  role: string;
  display_name: string;
  created_at: string;
  managed: boolean;
  // Children: whether an adult has turned their location sharing on.
  location_sharing?: boolean;
  avatar_url?: string;
  // A child login from before the 13+ rule that no adult has age-checked yet.
  needs_age_check?: boolean;
  // Adults viewing a child only: the child's sign-in details.
  username?: string | null;
  email?: string | null;
};
type Membership = { family_id: string; role: string; display_name: string; location_sharing?: boolean; families: Family | null };
type Chore = {
  id: string;
  family_id: string;
  title: string;
  assigned_to: string | null;
  points: number;
  completed_at: string | null;
  created_at: string;
  reward_cents?: number;
};
type Reward = { id: string; family_id: string; title: string; points: number; created_at: string };

interface FamilyCoreState {
  family: Family | null;
  membership: Membership | null;
  members: Member[];
  chores: Chore[];
  rewards: Reward[];
}

const initialState: FamilyCoreState = {
  family: null,
  membership: null,
  members: [],
  chores: [],
  rewards: [],
};

export default function useFamilyCore() {
  const { currentUser, apiAuthEnabled, csrfToken } = useAuth();
  const [result, setResult] = useState<{
    userId: string;
    state: FamilyCoreState;
    isLoading: boolean;
    error: string | null;
  }>();

  const useApi = Boolean(apiAuthEnabled && currentUser?.id);
  const userId = currentUser?.id ?? null;
  const canUseLiveData = Boolean(useApi && userId);
  const current = Boolean(useApi && result?.userId === userId);
  const state = current && result ? result.state : initialState;
  const isLoading = canUseLiveData && (!current || Boolean(result?.isLoading));
  const error = current ? result?.error ?? null : null;
  const identity = useRef({ useApi, userId });
  const requestSequence = useRef(0);

  useEffect(() => {
    identity.current = { useApi, userId };
  });

  const loadFamily = useCallback(async () => {
    if (!useApi || !userId || identity.current.useApi !== useApi || identity.current.userId !== userId) return;
    const sequence = ++requestSequence.current;
    const stillCurrent = () => sequence === requestSequence.current
      && identity.current.useApi === useApi && identity.current.userId === userId;
    setResult((previous) => ({
      userId,
      state: previous?.userId === userId ? previous.state : initialState,
      isLoading: true,
      error: null,
    }));

    try {
      const { ok, data } = await apiRequest<FamilyCoreState>('/api/family/core');
      if (!stillCurrent()) return;
      if (!ok) {
        setResult({ userId, state: initialState, isLoading: false, error: data.message ?? 'Could not load your family.' });
        return;
      }
      setResult({
        userId,
        state: {
          family: data.family ?? null,
          membership: data.membership ?? null,
          members: data.members ?? [],
          chores: data.chores ?? [],
          rewards: data.rewards ?? [],
        },
        isLoading: false,
        error: null,
      });
    } catch {
      if (!stillCurrent()) return;
      setResult({ userId, state: initialState, isLoading: false, error: 'Could not load your family. Check your connection and reload the page.' });
    }
  }, [useApi, userId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => { if (active) void loadFamily(); });
    return () => {
      active = false;
      requestSequence.current += 1;
    };
  }, [loadFamily]);

  // Posts to the API, then reloads the family on success.
  const post = useCallback(
    async (path: string, body: unknown, fallback: string): Promise<LiveResult> => {
      const { ok, data } = await apiRequest(path, { method: 'POST', body, csrfToken });
      if (!ok) return failed(data.message ?? fallback);
      await loadFamily();
      return { ok: true };
    },
    [csrfToken, loadFamily]
  );

  const ready = useCallback(
    () => Boolean(useApi && userId && identity.current.userId === userId),
    [useApi, userId]
  );

  const createFamily = useCallback(
    async ({ name, displayName }: { name: string; displayName: string }): Promise<LiveResult> => {
      if (!ready()) return NOT_LIVE;
      const familyName = name.trim();
      const memberName = displayName.trim();
      if (!familyName || !memberName) return failed('Family name and display name are required.');
      return post('/api/family', { name: familyName, displayName: memberName }, 'Could not create family.');
    },
    [post, ready]
  );

  const addChore = useCallback(
    async ({ title, points, rewardDollars, assignedTo }: { title: string; points: string | number; rewardDollars?: string | number; assignedTo?: string }): Promise<LiveResult> => {
      if (!ready()) return NOT_LIVE;
      if (!state.family?.id) return failed('Create a family before adding chores.');
      const parsedDollars = Number(rewardDollars);
      const rewardCents = Number.isFinite(parsedDollars) && parsedDollars > 0 ? Math.round(parsedDollars * 100) : 0;
      return post(
        '/api/family/chores',
        { title: title.trim(), points: Number(points) || 0, rewardCents, assignedTo: assignedTo || null },
        'Could not add chore.'
      );
    },
    [post, ready, state.family]
  );

  const toggleChore = useCallback(
    async (chore: Pick<Chore, 'id' | 'completed_at'>): Promise<LiveResult> => {
      if (!ready()) return NOT_LIVE;
      return post(`/api/family/chores/${chore.id}/toggle`, { completed: !chore.completed_at }, 'Could not update chore.');
    },
    [post, ready]
  );

  const addReward = useCallback(
    async ({ title, points }: { title: string; points: string | number }): Promise<LiveResult> => {
      if (!ready()) return NOT_LIVE;
      if (!state.family?.id) return failed('Create a family before adding rewards.');
      return post('/api/family/rewards', { title: title.trim(), points: Number(points) || 1 }, 'Could not add reward.');
    },
    [post, ready, state.family]
  );

  return useMemo(
    () => ({
      ...state,
      canUseLiveData,
      isLoading,
      error,
      createFamily,
      addChore,
      toggleChore,
      addReward,
      reload: loadFamily,
    }),
    [addChore, addReward, canUseLiveData, createFamily, error, isLoading, loadFamily, state, toggleChore]
  );
}
