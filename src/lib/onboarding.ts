import { runtimeConfig } from '../config/runtime';
import { apiRequest } from './apiClient';
import type { FamilyRole } from '../context/auth-context';
import { addManagedChild, createChildLogin, normalizeUsername } from '../hooks/useInvites';

export interface OnboardingDraft {
  account?: { name?: string; email?: string };
  familyName?: string;
  // role 'child' with under13 → managed profile (no login); otherwise child invites need confirmed13.
  // username: a child 13+'s sign-in on the family server (not secret; the password never goes in the draft).
  members?: { name: string; email: string; username?: string; role: FamilyRole; under13?: boolean; confirmed13?: boolean }[];
  values?: string[];
  rules?: string[];
}

export interface CreatedInvite {
  name: string;
  role: FamilyRole;
  code: string;
}

export type FinishResult =
  | { ok: true; familyName: string; invites: CreatedInvite[]; profiles: string[]; accounts: { name: string; username: string }[] }
  | { ok: false; message: string; step: 'family' | 'constitution' | 'invites' };

// On the family server a child 13+ gets a login straight away; their passwords
// are typed on the last step and passed in here, never saved in the draft.
export const directChildLogins = () => runtimeConfig.authMode === 'api';
export const isTeen = (member: { role: FamilyRole; under13?: boolean }) => member.role === 'child' && !member.under13;

// Turns the wizard's draft into the live family. Safe to run again after a
// failure: it reuses the family the person already has, only writes values
// and rules if the constitution has none yet, and skips people who already
// have a pending invite or are already in the family.
export async function finishOnboarding(
  draft: OnboardingDraft,
  userId: string,
  fallbackName: string,
  teenPasswords: Record<string, string> = {}
): Promise<FinishResult> {
  if (runtimeConfig.authMode === 'api') {
    const me = await apiRequest<{ csrf_token?: string | null }>('/api/auth/me');
    const csrfToken = me.data.csrf_token ?? null;
    if (!me.ok || !csrfToken) {
      return { ok: false, step: 'family', message: 'Please sign in before creating your family.' };
    }

    const core = await apiRequest<{ family?: { id: string; name: string } | null; membership?: { role: string } | null }>('/api/family/core');
    if (!core.ok) {
      return { ok: false, step: 'family', message: core.data.message ?? 'Could not check your family.' };
    }

    const familyName = core.data.family?.name ?? draft.familyName?.trim() ?? '';
    if (!core.data.family) {
      if (!familyName) return { ok: false, step: 'family', message: 'Give your family a name first.' };
      const created = await apiRequest('/api/family', {
        method: 'POST',
        body: { name: familyName, displayName: draft.account?.name?.trim() || fallbackName },
        csrfToken,
      });
      if (!created.ok) {
        return { ok: false, step: 'family', message: created.data.message ?? 'Could not create family.' };
      }
    } else if (core.data.membership && core.data.membership.role !== 'adult') {
      return { ok: false, step: 'family', message: 'You already belong to a family as a child; an adult there sets it up.' };
    }

    const existingInvitesRes = await apiRequest<{ invites?: { display_name: string; role: FamilyRole; code: string; accepted_at: string | null; revoked_at: string | null }[] }>('/api/family/invites');
    const pending = (existingInvitesRes.data.invites ?? []).filter((i) => !i.accepted_at && !i.revoked_at);

    const coreAfter = await apiRequest<{ family?: { id: string } | null; members?: { display_name: string }[] }>('/api/family/core');
    const apiFamilyId = coreAfter.data.family?.id;
    const existingNames = new Set((coreAfter.data.members ?? []).map((m) => m.display_name));

    const invites: CreatedInvite[] = [];
    const profiles: string[] = [];
    const accounts: { name: string; username: string }[] = [];
    for (const member of draft.members ?? []) {
      const name = member.name.trim();
      if (!name) continue;
      if (member.role === 'child' && member.under13) {
        if (!existingNames.has(name)) {
          const added = await addManagedChild(apiFamilyId, name, true, csrfToken);
          if (!added.ok) return { ok: false, step: 'invites', message: `${name}: ${added.message}` };
        }
        profiles.push(name);
        continue;
      }
      if (isTeen(member)) {
        if (!existingNames.has(name)) {
          const added = await createChildLogin(
            { displayName: name, username: member.username ?? '', email: member.email, password: teenPasswords[name] ?? '' },
            csrfToken
          );
          if (!added.ok) return { ok: false, step: 'invites', message: `${name}: ${added.message}` };
        }
        accounts.push({ name, username: normalizeUsername(member.username ?? '') });
        continue;
      }
      const already = pending.find((p) => p.display_name === name);
      if (already) {
        invites.push({ name, role: already.role, code: already.code });
        continue;
      }
      const invRes = await apiRequest<{ code: string }>('/api/family/invites', {
        method: 'POST',
        body: { role: member.role, displayName: name, email: member.email.trim(), childIs13Plus: member.role === 'child' && member.confirmed13 === true },
        csrfToken,
      });
      if (!invRes.ok || !invRes.data.code) {
        return { ok: false, step: 'invites', message: `${name}: ${invRes.data.message ?? 'Could not create invite.'}` };
      }
      invites.push({ name, role: member.role, code: invRes.data.code });
    }

    return { ok: true, familyName, invites, profiles, accounts };
  }

  return { ok: false, step: 'family', message: 'Setup needs a signed-in account on the family server.' };
}
