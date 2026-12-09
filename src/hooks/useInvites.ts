import { useCallback, useEffect, useState } from 'react';
import { NOT_LIVE, failed, type LiveResult } from './liveResult';
import type { FamilyRole } from '../context/auth-context';
import useAuth from '../context/useAuth';
import { runtimeConfig } from '../config/runtime';
import { apiRequest } from '../lib/apiClient';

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

// Invites are visible only to the family's adults (the API decides).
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
    return NOT_LIVE;
  };

  const addChildProfile = (displayName: string) => addManagedChild(familyId, displayName, apiAuthEnabled, csrfToken);

  return {
      invites: apiInvites,
      live: Boolean(apiAuthEnabled && familyId),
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
      // An adult turns a child's location sharing on or off.
      setLocationSharing: async (userId: string, enabled: boolean): Promise<LiveResult> => {
        const { ok, data } = await apiRequest(`/api/family/members/${userId}/location-sharing`, {
          method: 'POST',
          body: { enabled },
          csrfToken,
        });
        if (!ok) return failed(data.message ?? 'Could not change location sharing.');
        return { ok: true };
      },
      // An adult moves a member with a login between adult and child.
      setMemberRole: async (userId: string, role: 'adult' | 'child'): Promise<LiveResult> => {
        const { ok, data } = await apiRequest(`/api/family/members/${userId}/role`, {
          method: 'POST',
          body: role === 'child' ? { role, confirmed13: true } : { role },
          csrfToken,
        });
        if (!ok) return failed(data.message ?? 'Could not change the role.');
        return { ok: true };
      },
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
  return NOT_LIVE;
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

  return { ok: false, message: 'Invites need a signed-in account.' };
}
