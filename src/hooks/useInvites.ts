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

  // Child invites (own login) are only for children 13+, confirmed by the adult.
  const createInvite = async (details: { role: FamilyRole; displayName: string; email: string; childIs13Plus?: boolean }): Promise<LiveResult & { code?: string }> => {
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
      child_is_13_plus: details.role === 'child' && details.childIs13Plus === true,
    });
    if (error) return failed(error.message);
    await query.reload();
    return { ok: true, code: data.code };
  };

  const addChildProfile = (displayName: string) => addManagedChild(familyId, displayName, apiAuthEnabled, csrfToken);

  if (apiAuthEnabled) {
    return {
      invites: apiInvites,
      live: Boolean(familyId),
      error: apiError,
      createInvite,
      addChildProfile,
      // Children 13+ are created directly with a login; no invite.
      directChildLogins: true,
      addChildLogin: (details: ChildLoginDetails & { displayName: string }) => createChildLogin(details, csrfToken),
      // The child page: rename, give a managed child who turned 13 a login, reset a password.
      renameChild: async (userId: string, displayName: string): Promise<LiveResult> => {
        const { ok, data } = await apiRequest(`/api/family/members/${userId}/profile`, { method: 'POST', body: { displayName: displayName.trim() }, csrfToken });
        return ok ? { ok: true } : failed(data.message ?? 'Could not update the profile.');
      },
      setUpChildLogin: async (userId: string, details: ChildLoginDetails): Promise<LiveResult> => {
        const { ok, data } = await apiRequest(`/api/family/members/${userId}/login`, { method: 'POST', body: loginBody(details), csrfToken });
        return ok ? { ok: true } : failed(data.message ?? 'Could not set up the login.');
      },
      resetChildPassword: async (userId: string, password: string): Promise<LiveResult> => {
        const { ok, data } = await apiRequest(`/api/family/members/${userId}/password`, { method: 'POST', body: { password }, csrfToken });
        return ok ? { ok: true } : failed(data.message ?? 'Could not reset the password.');
      },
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
      // '13_plus' keeps the child's login; 'under_13' turns it into a managed profile with no login.
      settleChildAge: async (userId: string, decision: '13_plus' | 'under_13'): Promise<LiveResult> => {
        const { ok, data } = await apiRequest(`/api/family/members/${userId}/age`, {
          method: 'POST',
          body: { decision },
          csrfToken,
        });
        if (!ok) return failed(data.message ?? 'Could not update the child’s age.');
        return { ok: true };
      },
    };
  }

  return {
    invites: query.data,
    live: query.live,
    error: query.error,
    createInvite,
    addChildProfile,
    // The Supabase backend (CI and local only) cannot create another person's login from the browser, so children 13+ still get an invite there.
    directChildLogins: false,
    addChildLogin: async (): Promise<LiveResult & { id?: string }> => failed('Creating a child’s login needs the family server.'),
    renameChild: async (): Promise<LiveResult> => failed('Editing a child’s profile needs the family server.'),
    setUpChildLogin: async (): Promise<LiveResult> => failed('Creating a child’s login needs the family server.'),
    resetChildPassword: async (): Promise<LiveResult> => failed('Resetting a child’s password needs the family server.'),
    // The Supabase backend never reports a pending age check (see needs_age_check).
    settleChildAge: async (): Promise<LiveResult> => failed('Age checks are handled by the family server.'),
    revokeInvite: (id: string) => query.write((db) => db.from('family_invites').update({ revoked_at: new Date().toISOString() }).eq('id', id)),
    removeMember: (userId: string) => query.write((db, fid) => db.from('family_members').delete().eq('family_id', fid).eq('user_id', userId)),
  };
}

// A child under 13 has no login: an adult adds them as a managed profile.
export async function addManagedChild(
  familyId: string | undefined,
  displayName: string,
  apiMode: boolean,
  csrfToken?: string | null
): Promise<LiveResult & { id?: string }> {
  if (!familyId) return failed('Create a family first.');
  const name = displayName.trim();
  if (!name) return failed('Give the child a name.');
  if (apiMode) {
    const { ok, data } = await apiRequest<{ id: string }>('/api/family/children', {
      method: 'POST',
      body: { displayName: name },
      csrfToken,
    });
    if (!ok) return failed(data.message ?? 'Could not add the child profile.');
    return { ok: true, id: data.id };
  }
  if (!supabase) return failed('Adding a child needs a live backend.');
  const { data, error } = await supabase.rpc('add_child_profile', { target_family_id: familyId, child_name: name });
  if (error) return failed(error.message);
  return { ok: true, id: data };
}

// Sign-in details an adult gives a child 13+: a username (required, for children
// without an email), an optional email and a password.
export interface ChildLoginDetails {
  username: string;
  email?: string;
  password: string;
}

// Usernames: 3 to 30 of a-z 0-9 . _ -, starting and ending with a letter or digit (the server checks too).
export const USERNAME_PATTERN = '[a-z0-9][a-z0-9._\\-]{1,28}[a-z0-9]';
export const normalizeUsername = (raw: string) => raw.trim().toLowerCase();

const loginBody = (details: ChildLoginDetails) => ({
  username: normalizeUsername(details.username),
  email: (details.email ?? '').trim(),
  password: details.password,
  confirmed13: true,
});

// A child 13+ gets their own login straight away (family server only): the adult
// confirms the age and picks the starting password. The password is never stored here.
export async function createChildLogin(
  details: ChildLoginDetails & { displayName: string },
  csrfToken?: string | null
): Promise<LiveResult & { id?: string }> {
  const name = details.displayName.trim();
  if (!name) return failed('Give the child a name.');
  const { ok, data } = await apiRequest<{ id: string }>('/api/family/children/login', {
    method: 'POST',
    body: { displayName: name, ...loginBody(details) },
    csrfToken,
  });
  if (!ok) return failed(data.message ?? 'Could not create the child’s account.');
  return { ok: true, id: data.id };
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
