import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useAuth from '../context/useAuth';
import { apiRequest } from '../lib/apiClient';
import { supabase } from '../lib/supabase';
import type { Tables } from '../types/database';
import { NOT_LIVE, failed, fromError, type LiveResult } from './liveResult';

type Family = Pick<Tables<'families'>, 'id' | 'name' | 'created_by' | 'created_at'>;
type Member = Pick<Tables<'family_members'>, 'family_id' | 'user_id' | 'role' | 'display_name' | 'created_at' | 'managed'> & {
  avatar_url?: string;
  // PHP API only: a child login from before the 13+ rule that no adult has age-checked yet.
  needs_age_check?: boolean;
  // PHP API, adults viewing a child only: the child's sign-in details.
  username?: string | null;
  email?: string | null;
};
type Membership = Pick<Tables<'family_members'>, 'family_id' | 'role' | 'display_name'> & { families: Family | null };
type Chore = Pick<Tables<'chores'>, 'id' | 'family_id' | 'title' | 'assigned_to' | 'points' | 'completed_at' | 'created_at'> & {
  reward_cents?: number;
};
type Reward = Pick<Tables<'rewards'>, 'id' | 'family_id' | 'title' | 'points' | 'created_at'>;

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
  const { currentUser, apiAuthEnabled, supabaseAuthEnabled, csrfToken } = useAuth();
  const [result, setResult] = useState<{
    userId: string;
    state: FamilyCoreState;
    isLoading: boolean;
    error: string | null;
  }>();

  const db = supabaseAuthEnabled && currentUser?.id ? supabase : null;
  const useApi = Boolean(apiAuthEnabled && currentUser?.id);
  const userId = currentUser?.id ?? null;
  const canUseLiveData = Boolean((db || useApi) && userId);
  const current = Boolean((db || useApi) && result?.userId === userId);
  const state = current && result ? result.state : initialState;
  const isLoading = canUseLiveData && (!current || Boolean(result?.isLoading));
  const error = current ? result?.error ?? null : null;
  const identity = useRef({ db, useApi, userId });
  const requestSequence = useRef(0);

  useEffect(() => {
    identity.current = { db, useApi, userId };
  });

  const loadFamily = useCallback(async () => {
    if ((!db && !useApi) || !userId || identity.current.db !== db || identity.current.useApi !== useApi || identity.current.userId !== userId) return;
    const sequence = ++requestSequence.current;
    const stillCurrent = () => sequence === requestSequence.current
      && identity.current.db === db && identity.current.useApi === useApi && identity.current.userId === userId;
    setResult((previous) => ({
      userId,
      state: previous?.userId === userId ? previous.state : initialState,
      isLoading: true,
      error: null,
    }));

    if (useApi) {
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
      return;
    }

    if (!db) return;

    try {
      const { data: memberships, error: membershipError } = await db
        .from('family_members')
        .select('family_id, role, display_name, families(id, name, created_by, created_at)')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .limit(1);

      if (!stillCurrent()) return;
      if (membershipError) {
        setResult({ userId, state: initialState, isLoading: false, error: membershipError.message });
        return;
      }

      const membership = memberships?.[0] ?? null;
      const family = membership?.families ?? null;

      if (!family) {
        setResult({ userId, state: initialState, isLoading: false, error: null });
        return;
      }

      const [{ data: members, error: membersError }, { data: chores, error: choresError }, { data: rewards, error: rewardsError }] =
        await Promise.all([
          db
            .from('family_members')
            .select('family_id, user_id, role, display_name, created_at, managed')
            .eq('family_id', family.id)
            .order('created_at', { ascending: true }),
          db
            .from('chores')
            .select('id, family_id, title, assigned_to, points, completed_at, created_at')
            .eq('family_id', family.id)
            .order('created_at', { ascending: false }),
          db
            .from('rewards')
            .select('id, family_id, title, points, created_at')
            .eq('family_id', family.id)
            .order('created_at', { ascending: false }),
        ]);

      const nextError = membersError ?? choresError ?? rewardsError;
      if (!stillCurrent()) return;
      if (nextError) {
        setResult({ userId, state: initialState, isLoading: false, error: nextError.message });
        return;
      }

      setResult({
        userId,
        state: { family, membership, members: members ?? [], chores: chores ?? [], rewards: rewards ?? [] },
        isLoading: false,
        error: null,
      });
    } catch {
      if (!stillCurrent()) return;
      setResult({ userId, state: initialState, isLoading: false,
        error: 'Could not load your family. Check your connection and reload the page.' });
    }
  }, [db, useApi, userId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => { if (active) void loadFamily(); });
    return () => {
      active = false;
      requestSequence.current += 1;
    };
  }, [loadFamily]);

  const createFamily = useCallback(
    async ({ name, displayName }: { name: string; displayName: string }): Promise<LiveResult> => {
      if ((!db && !useApi) || !userId || identity.current.userId !== userId) return NOT_LIVE;

      const familyName = name.trim();
      const memberName = displayName.trim();
      if (!familyName || !memberName) return failed('Family name and display name are required.');

      if (useApi) {
        const { ok, data } = await apiRequest('/api/family', {
          method: 'POST',
          body: { name: familyName, displayName: memberName },
          csrfToken,
        });
        if (!ok) return failed(data.message ?? 'Could not create family.');
        await loadFamily();
        return { ok: true };
      }

      if (!db) return NOT_LIVE;

      const { data: family, error: familyError } = await db
        .from('families')
        .insert({ name: familyName, created_by: userId })
        .select('id, name, created_by, created_at')
        .single();

      if (familyError) return fromError(familyError);
      if (identity.current.db !== db || identity.current.userId !== userId) return NOT_LIVE;

      const { error: memberError } = await db.from('family_members').insert({
        family_id: family.id,
        user_id: userId,
        // The creator is always the family's first adult; the database
        // rejects any other first member.
        role: 'adult',
        display_name: memberName,
      });

      if (memberError) return fromError(memberError);

      await loadFamily();
      return { ok: true };
    },
    [db, useApi, userId, csrfToken, loadFamily]
  );

  const addChore = useCallback(
    async ({ title, points, rewardDollars, assignedTo }: { title: string; points: string | number; rewardDollars?: string | number; assignedTo?: string }): Promise<LiveResult> => {
      if ((!db && !useApi) || !userId || identity.current.userId !== userId) return NOT_LIVE;
      if (!state.family?.id) return failed('Create a family before adding chores.');

      if (useApi) {
        const parsedDollars = Number(rewardDollars);
        const rewardCents = Number.isFinite(parsedDollars) && parsedDollars > 0 ? Math.round(parsedDollars * 100) : 0;
        const { ok, data } = await apiRequest('/api/family/chores', {
          method: 'POST',
          body: { title: title.trim(), points: Number(points) || 0, rewardCents, assignedTo: assignedTo || null },
          csrfToken,
        });
        if (!ok) return failed(data.message ?? 'Could not add chore.');
        await loadFamily();
        return { ok: true };
      }

      if (!db) return NOT_LIVE;

      const { error: insertError } = await db.from('chores').insert({
        family_id: state.family.id,
        title: title.trim(),
        points: Number(points) || 0,
        assigned_to: assignedTo || null,
      });

      if (insertError) return fromError(insertError);
      await loadFamily();
      return { ok: true };
    },
    [db, useApi, userId, csrfToken, loadFamily, state.family]
  );

  const toggleChore = useCallback(
    async (chore: Pick<Chore, 'id' | 'completed_at'>): Promise<LiveResult> => {
      if ((!db && !useApi) || !userId || identity.current.userId !== userId) return NOT_LIVE;

      if (useApi) {
        const { ok, data } = await apiRequest(`/api/family/chores/${chore.id}/toggle`, {
          method: 'POST',
          body: { completed: !chore.completed_at },
          csrfToken,
        });
        if (!ok) return failed(data.message ?? 'Could not update chore.');
        await loadFamily();
        return { ok: true };
      }

      if (!db) return NOT_LIVE;
      // Children may only complete chores through this function; direct
      // updates to chores are adult-only.
      const { error: updateError } = await db.rpc('set_chore_completed', {
        target_chore_id: chore.id,
        completed: !chore.completed_at,
      });

      if (updateError) return fromError(updateError);
      await loadFamily();
      return { ok: true };
    },
    [db, useApi, userId, csrfToken, loadFamily]
  );

  const addReward = useCallback(
    async ({ title, points }: { title: string; points: string | number }): Promise<LiveResult> => {
      if ((!db && !useApi) || !userId || identity.current.userId !== userId) return NOT_LIVE;
      if (!state.family?.id) return failed('Create a family before adding rewards.');

      if (useApi) {
        const { ok, data } = await apiRequest('/api/family/rewards', {
          method: 'POST',
          body: { title: title.trim(), points: Number(points) || 1 },
          csrfToken,
        });
        if (!ok) return failed(data.message ?? 'Could not add reward.');
        await loadFamily();
        return { ok: true };
      }

      if (!db) return NOT_LIVE;

      const { error: insertError } = await db.from('rewards').insert({
        family_id: state.family.id,
        title: title.trim(),
        points: Number(points) || 1,
      });

      if (insertError) return fromError(insertError);
      await loadFamily();
      return { ok: true };
    },
    [db, useApi, userId, csrfToken, loadFamily, state.family]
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
