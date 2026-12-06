import { useCallback, useEffect, useState } from 'react';
import useLiveQuery from './useLiveQuery';
import { failed, type LiveResult } from './liveResult';
import type { FamilyRole } from '../context/auth-context';
import useAuth from '../context/useAuth';
import { runtimeConfig } from '../config/runtime';
import { apiRequest } from '../lib/apiClient';
import { supabase } from '../lib/supabase';

export type InviteState = 'pending' | 'accepted' | 'revoked' | 'expired';

export interface InviteRecord {
  id: string;
  code: string;
  role: FamilyRole;
  display_name: string;
  email: string | null;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
}

export function inviteState(invite: { accepted_at: string | null; revoked_at: string | null; expires_at: string }): InviteState {
  if (invite.accepted_at) return 'accepted';
  if (invite.revoked_at) return 'revoked';
  if (new Date(invite.expires_at).getTime() < Date.now()) return 'expired';
  return 'pending';
}

export const inviteLink = (code: string) => `${window.location.origin}/join?code=${code}`;

// Invites are visible only to the family's adults (the database decides).
export default function useInvites(familyId: string | undefined) {
  const { apiAuthEnabled, csrfToken } = useAuth();
  const [apiInvites, setApiInvites] = useState<InviteRecord[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadApiInvites = useCallback(async () => {
    if (!apiAuthEnabled || !familyId) return;
    try {
      const { ok, data } = await apiRequest<{ invites: InviteRecord[] }>('/api/family/invites');
      if (!ok) {
        setApiError(data.message ?? 'Could not load invites.');
        return;
      }
      setApiInvites(data.invites ?? []);
      setApiError(null);
    } catch {
      setApiError('Could not load invites.');
    }
  }, [apiAuthEnabled, familyId]);

  // Initial load; state is only set from the request's callbacks, and a
  // response that arrives after the family changes is dropped.
  useEffect(() => {
    if (!apiAuthEnabled || !familyId) return;
    let cancelled = false;
    apiRequest<{ invites: InviteRecord[] }>('/api/family/invites')
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (!ok) {
          setApiError(data.message ?? 'Could not load invites.');
          return;
        }
        setApiInvites(data.invites ?? []);
        setApiError(null);
      })
      .catch(() => {
        if (!cancelled) setApiError('Could not load invites.');
      });
    return () => {
      cancelled = true;
    };
  }, [apiAuthEnabled, familyId]);

  const query = useLiveQuery(apiAuthEnabled ? undefined : familyId, [], (db, fid) =>
    db
      .from('family_invites')
      .select('id, code, role, display_name, email, created_at, expires_at, accepted_at, revoked_at')
      .eq('family_id', fid)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => ({ data: data ?? [], error }))
  );

  const createInvite = async (details: { role: FamilyRole; displayName: string; email: string }): Promise<LiveResult & { code?: string }> => {
    if (!familyId) return failed('Create a family first.');
    if (apiAuthEnabled) {
      const { ok, data } = await apiRequest<{ code: string }>('/api/family/invites', {
        method: 'POST',
        body: details,
        csrfToken,
      });
      if (!ok) return failed(data.message ?? 'Could not create invite.');
      await loadApiInvites();
      return { ok: true, code: data.code };
    }
    if (!supabase) return failed('Create a family first.');
    const { data, error } = await supabase.rpc('create_family_invite', {
      target_family_id: familyId,
      invite_role: details.role,
      invite_name: details.displayName,
      invite_email: details.email.trim() || undefined,
    });
    if (error) return failed(error.message);
    await query.reload();
    return { ok: true, code: data.code };
  };

  if (apiAuthEnabled) {
    return {
      invites: apiInvites,
      live: Boolean(familyId),
      error: apiError,
      createInvite,
      revokeInvite: async (id: string): Promise<LiveResult> => {
        const { ok, data } = await apiRequest(`/api/family/invites/${id}/revoke`, { method: 'POST', csrfToken });
        if (!ok) return failed(data.message ?? 'Could not revoke invite.');
        await loadApiInvites();
        return { ok: true };
      },
      removeMember: async (userId: string): Promise<LiveResult> => {
        const { ok, data } = await apiRequest(`/api/family/members/${userId}`, { method: 'DELETE', csrfToken });
        if (!ok) return failed(data.message ?? 'Could not remove member.');
        return { ok: true };
      },
    };
  }

  return {
    invites: query.data,
    live: query.live,
    error: query.error,
    createInvite,
    revokeInvite: (id: string) => query.write((db) => db.from('family_invites').update({ revoked_at: new Date().toISOString() }).eq('id', id)),
    removeMember: (userId: string) => query.write((db, fid) => db.from('family_members').delete().eq('family_id', fid).eq('user_id', userId)),
  };
}

// Accepting doesn't need a family yet, so it lives outside the hook.
export async function acceptInvite(code: string, csrfToken?: string | null): Promise<
  { ok: true; familyName: string; role: FamilyRole; displayName: string } | { ok: false; message: string }
> {
  if (runtimeConfig.authMode === 'api') {
    let token = csrfToken ?? null;
    if (!token) {
      const me = await apiRequest<{ csrf_token?: string | null }>('/api/auth/me');
      token = me.data.csrf_token ?? null;
    }
    const { ok, data } = await apiRequest<{ familyName?: string; role?: FamilyRole; displayName?: string }>(
      '/api/family/invites/accept',
      { method: 'POST', body: { code }, csrfToken: token }
    );
    if (!ok) return { ok: false, message: data.message ?? 'The invite could not be accepted.' };
    return {
      ok: true,
      familyName: data.familyName ?? '',
      role: data.role ?? 'child',
      displayName: data.displayName ?? '',
    };
  }

  if (!supabase) return { ok: false, message: 'Invites need a live backend.' };
  const { data, error } = await supabase.rpc('accept_family_invite', { invite_code: code });
  if (error) return { ok: false, message: error.message };
  const result = data as { ok: boolean; message?: string; family_name?: string; role?: FamilyRole; display_name?: string };
  if (!result.ok) return { ok: false, message: result.message ?? 'The invite could not be accepted.' };
  return { ok: true, familyName: result.family_name ?? '', role: result.role ?? 'child', displayName: result.display_name ?? '' };
}
