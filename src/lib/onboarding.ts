import { runtimeConfig } from '../config/runtime';
import { apiRequest } from './apiClient';
import { supabase } from './supabase';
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

  if (!supabase) return { ok: false, step: 'family', message: 'Setup needs a live backend.' };
  const db = supabase;

  // 1. The family: reuse the person's family, or create it with them as its first adult.
  const { data: existing, error: memberError } = await db
    .from('family_members')
    .select('family_id, role, families(name)')
    .eq('user_id', userId)
    .limit(1);
  if (memberError) return { ok: false, step: 'family', message: memberError.message };

  let familyId = existing?.[0]?.family_id ?? null;
  let familyName = existing?.[0]?.families?.name ?? draft.familyName ?? '';
  if (existing?.[0] && existing[0].role !== 'adult') {
    return { ok: false, step: 'family', message: 'You already belong to a family as a child; an adult there sets it up.' };
  }

  if (!familyId) {
    const name = draft.familyName?.trim();
    if (!name) return { ok: false, step: 'family', message: 'Give your family a name first.' };
    const { data: family, error } = await db.from('families').insert({ name, created_by: userId }).select('id, name').single();
    if (error) return { ok: false, step: 'family', message: error.message };
    const { error: joinError } = await db.from('family_members').insert({
      family_id: family.id,
      user_id: userId,
      role: 'adult',
      display_name: draft.account?.name?.trim() || fallbackName,
    });
    if (joinError) return { ok: false, step: 'family', message: joinError.message };
    familyId = family.id;
    familyName = family.name;
  }

  // 2. The constitution's starting values and rules, only if it has none yet.
  const [{ count: valueCount }, { count: ruleCount }] = await Promise.all([
    db.from('constitution_values').select('id', { count: 'exact', head: true }).eq('family_id', familyId),
    db.from('constitution_rules').select('id', { count: 'exact', head: true }).eq('family_id', familyId),
  ]);
  const values = (draft.values ?? []).map((v) => v.trim()).filter(Boolean);
  const rules = (draft.rules ?? []).map((r) => r.trim()).filter(Boolean);

  if (!valueCount && values.length) {
    const { error } = await db
      .from('constitution_values')
      .insert(values.map((title, position) => ({ family_id: familyId, title, position })));
    if (error) return { ok: false, step: 'constitution', message: error.message };
  }
  if (!ruleCount && rules.length) {
    const { error } = await db
      .from('constitution_rules')
      .insert(rules.map((body, position) => ({ family_id: familyId, body, position })));
    if (error) return { ok: false, step: 'constitution', message: error.message };
  }

  // 3. One invite per family member entered, skipping any already invited.
  const { data: pending, error: inviteListError } = await db
    .from('family_invites')
    .select('display_name, role, code')
    .eq('family_id', familyId)
    .is('accepted_at', null)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString());
  if (inviteListError) return { ok: false, step: 'invites', message: inviteListError.message };

  const { data: currentMembers } = await db.from('family_members').select('display_name').eq('family_id', familyId);
  const existingNames = new Set((currentMembers ?? []).map((m) => m.display_name));

  const invites: CreatedInvite[] = [];
  const profiles: string[] = [];
  for (const member of draft.members ?? []) {
    const name = member.name.trim();
    if (!name) continue;
    if (member.role === 'child' && member.under13) {
      if (!existingNames.has(name)) {
        const added = await addManagedChild(familyId, name, false);
        if (!added.ok) return { ok: false, step: 'invites', message: `${name}: ${added.message}` };
      }
      profiles.push(name);
      continue;
    }
    const already = pending?.find((p) => p.display_name === name);
    if (already) {
      invites.push({ name, role: already.role as FamilyRole, code: already.code });
      continue;
    }
    const { data, error } = await db.rpc('create_family_invite', {
      target_family_id: familyId,
      invite_role: member.role,
      invite_name: name,
      invite_email: member.email.trim() || undefined,
      child_is_13_plus: member.role === 'child' && member.confirmed13 === true,
    });
    if (error) return { ok: false, step: 'invites', message: `${name}: ${error.message}` };
    invites.push({ name, role: member.role, code: data.code });
  }

  return { ok: true, familyName, invites, profiles, accounts: [] };
}
