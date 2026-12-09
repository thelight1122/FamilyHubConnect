import { useState } from 'react';
import { paths } from '../../config/paths';
import BackHeader from '../../components/BackHeader';
import Toast from '../../components/Toast';
import useToast from '../../hooks/useToast';
import useAuth from '../../context/useAuth';
import useFamilyCore from '../../hooks/useFamilyCore';
import useInvites, { inviteLink, inviteState } from '../../hooks/useInvites';
import ChildLoginFields from '../../components/ChildLoginFields';

const inputClass = 'w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm';
const STATE_CLASS = {
  pending: 'bg-amber-50 text-amber-700',
  accepted: 'bg-emerald-50 text-emerald-700',
  revoked: 'bg-slate-100 text-slate-500',
  expired: 'bg-slate-100 text-slate-500',
};

// Everyone sees who is in the family; adults also invite and remove people.
const MEMBER_KINDS = [
  { kind: 'adult', label: 'Adult' },
  { kind: 'teen', label: 'Child 13+' },
  { kind: 'young', label: 'Child under 13' },
];

// A child's panel: rename them; give a managed child (no login) who has turned 13
// a login; or set a new password for a child who has one.
function ChildPanel({ member, invites, onDone, onError }) {
  const [name, setName] = useState(member.display_name);
  const [login, setLogin] = useState({ username: '', email: '', password: '', confirmed13: false });
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (action, success) => {
    setBusy(true);
    const outcome = await action();
    setBusy(false);
    if (outcome.ok) onDone(success);
    else onError(outcome.message);
  };

  return (
    <div className="mt-3 space-y-4 border-t border-slate-100 pt-3">
      <form
        aria-label={`Rename ${member.display_name}`}
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => invites.renameChild(member.user_id, name), `Saved ${name.trim()}`);
        }}
      >
        <label className="block text-xs font-bold text-slate-500" htmlFor={`name-${member.user_id}`}>Name</label>
        <div className="flex gap-2">
          <input id={`name-${member.user_id}`} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} className={inputClass} />
          <button type="submit" disabled={busy || !name.trim() || name.trim() === member.display_name} className="rounded-xl bg-primary px-4 text-sm font-bold text-white disabled:opacity-50">
            Save
          </button>
        </div>
      </form>

      {member.managed ? (
        <form
          aria-label={`Set up a login for ${member.display_name}`}
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => invites.setUpChildLogin(member.user_id, login), `${member.display_name} can now sign in as ${login.username.trim().toLowerCase()}`);
          }}
        >
          <p className="text-xs font-bold text-slate-500">Set up a login</p>
          <p className="text-xs text-slate-500">
            Children under 13 can&rsquo;t have a login. Once {member.display_name} turns 13 you can give them one here.
          </p>
          <label className="flex items-start gap-2 text-xs font-semibold text-slate-600">
            <input
              type="checkbox"
              checked={login.confirmed13}
              onChange={(e) => setLogin((l) => ({ ...l, confirmed13: e.target.checked }))}
              required
              className="mt-0.5"
            />
            I am their parent or guardian and confirm they are 13 or older.
          </label>
          {login.confirmed13 && (
            <>
              <ChildLoginFields value={login} onChange={(patch) => setLogin((l) => ({ ...l, ...patch }))} idPrefix={`login-${member.user_id}`} />
              <button type="submit" disabled={busy} className="w-full rounded-xl bg-primary py-2.5 text-sm font-bold text-white disabled:opacity-50">
                Create their login
              </button>
            </>
          )}
        </form>
      ) : (
        <form
          aria-label={`Reset ${member.display_name}'s password`}
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => invites.resetChildPassword(member.user_id, newPassword), `New password set for ${member.display_name}`);
          }}
        >
          <p className="text-xs font-bold text-slate-500">Sign-in</p>
          <p className="text-xs text-slate-500">
            {member.username ? <>Username: <strong>{member.username}</strong></> : 'No username yet.'}
            {member.email ? <> · Email: <strong>{member.email}</strong></> : null}
          </p>
          <label className="block text-xs font-bold text-slate-500" htmlFor={`pw-${member.user_id}`}>New password</label>
          <div className="flex gap-2">
            <input
              id={`pw-${member.user_id}`}
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="At least 8 characters"
              className={inputClass}
            />
            <button type="submit" disabled={busy || newPassword.length < 8} className="rounded-xl bg-primary px-4 text-sm font-bold text-white disabled:opacity-50">
              Reset
            </button>
          </div>
          <p className="text-xs text-slate-500">They are signed out everywhere and use the new password next time.</p>
        </form>
      )}
    </div>
  );
}

export default function FamilyMembersPage() {
  const [toast, showToast] = useToast();
  const { currentUser, startChildMode } = useAuth();

  const handToChild = async (member) => {
    if (!window.confirm(`Hand the phone to ${member.display_name}? The app will switch to their view. Your password switches it back.`)) return;
    const outcome = await startChildMode(member.user_id);
    if (!outcome.ok) showToast(outcome.message);
  };
  const { family, membership, members, canUseLiveData, reload } = useFamilyCore();
  const isAdult = membership?.role === 'adult';
  const invites = useInvites(isAdult ? family?.id : undefined);
  // kind: 'adult' | 'teen' (child 13+, own login) | 'young' (child under 13, managed profile, no login)
  const blankForm = { displayName: '', kind: 'adult', email: '', username: '', password: '', confirmed13: false };
  const [form, setForm] = useState(blankForm);
  const [latestCode, setLatestCode] = useState(null);
  // The child whose panel is open (adults on the family server only).
  const [openChildId, setOpenChildId] = useState(null);
  // On the family server a child 13+ gets a login straight away instead of an invite.
  const directTeen = form.kind === 'teen' && invites.directChildLogins;

  const share = async (code, name) => {
    const url = inviteLink(code);
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Join ${family?.name ?? 'our family'}`,
          text: `${name}, here's your invite to Family Hub Connect:\n${url}`,
          url,
        });
        return;
      }
      await navigator.clipboard.writeText(url);
      showToast('Invite link copied');
    } catch {
      // Sharing was cancelled or the clipboard is unavailable; the link is shown on screen.
    }
  };

  const create = async (event) => {
    event.preventDefault();
    if (form.kind === 'young') {
      const added = await invites.addChildProfile(form.displayName);
      if (!added.ok) {
        showToast(added.message);
        return;
      }
      setLatestCode(null);
      setForm(blankForm);
      showToast(`${form.displayName.trim()} added`);
      reload();
      return;
    }
    if (directTeen) {
      const added = await invites.addChildLogin({
        displayName: form.displayName,
        username: form.username,
        email: form.email,
        password: form.password,
      });
      if (!added.ok) {
        showToast(added.message);
        return;
      }
      setLatestCode(null);
      setForm(blankForm);
      showToast(`${form.displayName.trim()} can now sign in as ${form.username.trim().toLowerCase()}`);
      reload();
      return;
    }
    const outcome = await invites.createInvite({
      role: form.kind === 'teen' ? 'child' : 'adult',
      displayName: form.displayName,
      email: form.email,
      childIs13Plus: form.kind === 'teen' && form.confirmed13,
    });
    if (!outcome.ok) {
      showToast(outcome.message);
      return;
    }
    setLatestCode({ code: outcome.code, name: form.displayName });
    setForm(blankForm);
    showToast('Invite created');
  };

  const remove = async (member) => {
    if (!window.confirm(`Remove ${member.display_name} from the family? They can rejoin with a new invite.`)) return;
    const outcome = await invites.removeMember(member.user_id);
    showToast(outcome.ok ? `${member.display_name} removed` : outcome.message);
    if (outcome.ok) reload();
  };

  // Fixes an account shown as the wrong role. A child login needs the 13+ confirmation.
  const changeRole = async (member) => {
    const next = member.role === 'adult' ? 'child' : 'adult';
    const question = next === 'adult'
      ? `Make ${member.display_name} an adult? They will see and manage everything adults can.`
      : `Make ${member.display_name} a child? Confirm they are 13 or older; they keep their login but lose adult tools.`;
    if (!window.confirm(question)) return;
    const outcome = await invites.setMemberRole(member.user_id, next);
    showToast(outcome.ok ? `${member.display_name} is now ${next === 'adult' ? 'an adult' : 'a child'}` : outcome.message);
    if (outcome.ok) reload();
  };

  // A child login made before the 13+ rule stays paused until an adult decides.
  const settleAge = async (member, decision) => {
    if (
      decision === 'under_13' &&
      !window.confirm(
        `${member.display_name} will no longer be able to sign in. Their login is removed and you manage their profile instead. Continue?`
      )
    ) {
      return;
    }
    const outcome = await invites.settleChildAge(member.user_id, decision);
    if (!outcome.ok) {
      showToast(outcome.message);
      return;
    }
    showToast(decision === '13_plus' ? `${member.display_name} can sign in again` : `${member.display_name} is now a child profile`);
    reload();
  };

  const awaitingAgeCheck = isAdult ? members.filter((member) => member.needs_age_check) : [];

  return (
    <div className="relative flex min-h-screen w-full flex-col max-w-md mx-auto bg-white shadow-xl overflow-x-hidden">
      <Toast message={toast} />
      <BackHeader title="Family" backTo={paths.more} />

      <main className="flex-1 space-y-8 p-4 pb-28">
        {!canUseLiveData || !family ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm font-semibold text-slate-500">
            Sign in to a live family to see members and invite people.
          </p>
        ) : (
          <>
            {awaitingAgeCheck.length > 0 && (
              <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4" aria-label="Age check needed">
                <h2 className="text-base font-bold text-amber-900">Confirm your children&rsquo;s ages</h2>
                <p className="text-sm text-amber-900">
                  These children joined with their own login before we asked about age. Children under 13 can&rsquo;t have a login, so they
                  can&rsquo;t sign in until you confirm.
                </p>
                <ul className="space-y-2">
                  {awaitingAgeCheck.map((member) => (
                    <li key={member.user_id} className="space-y-2 rounded-lg bg-white p-3">
                      <p className="text-sm font-bold">{member.display_name}</p>
                      <div className="flex gap-2">
                        <button
                          onClick={() => settleAge(member, '13_plus')}
                          className="flex-1 rounded-lg bg-primary py-2 text-xs font-bold text-white"
                        >
                          They&rsquo;re 13 or older
                        </button>
                        <button
                          onClick={() => settleAge(member, 'under_13')}
                          className="flex-1 rounded-lg border border-slate-300 py-2 text-xs font-bold text-slate-700"
                        >
                          They&rsquo;re under 13
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section>
              <h2 className="text-lg font-bold">{family.name}</h2>
              <ul className="mt-3 space-y-2">
                {members.map((member) => {
                  // Adults on the family server open a child's panel by tapping their name.
                  const canOpen = isAdult && invites.directChildLogins && member.role === 'child';
                  const isOpen = canOpen && openChildId === member.user_id;
                  const details = (
                    <>
                      <p className="text-sm font-bold">
                        {member.display_name}
                        {member.user_id === currentUser?.id && <span className="ml-1 text-xs font-medium text-slate-400">(you)</span>}
                      </p>
                      <p className="text-xs capitalize text-slate-500">
                        {member.role}
                        {member.managed && <span className="normal-case"> · managed profile, no login</span>}
                        {isAdult && member.username && <span className="normal-case"> · signs in as {member.username}</span>}
                        {isAdult && member.needs_age_check && <span className="normal-case text-amber-700"> · age check needed</span>}
                      </p>
                    </>
                  );
                  return (
                    <li key={member.user_id} className="rounded-xl border border-slate-100 p-3">
                      <div className="flex items-center gap-3">
                        <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 font-bold text-primary">
                          {member.display_name.slice(0, 1).toUpperCase()}
                        </span>
                        {canOpen ? (
                          <button
                            onClick={() => setOpenChildId(isOpen ? null : member.user_id)}
                            aria-expanded={isOpen}
                            aria-label={`${member.display_name}: edit profile and login`}
                            className="min-w-0 flex-1 text-left"
                          >
                            {details}
                          </button>
                        ) : (
                          <div className="min-w-0 flex-1">{details}</div>
                        )}
                        {canOpen && (
                          <span className="material-symbols-outlined text-slate-400" aria-hidden="true">{isOpen ? 'expand_less' : 'chevron_right'}</span>
                        )}
                        {isAdult && member.managed && (
                          <button
                            onClick={() => handToChild(member)}
                            className="flex items-center gap-1 rounded-lg bg-violet-50 px-2 py-1 text-xs font-bold text-violet-700 hover:bg-violet-100"
                          >
                            <span className="material-symbols-outlined text-sm">child_care</span>
                            Child mode
                          </button>
                        )}
                        {isAdult && member.user_id !== currentUser?.id && !member.managed && (
                          <button onClick={() => changeRole(member)} className="rounded-lg px-2 py-1 text-xs font-bold text-primary hover:bg-primary/5">
                            {member.role === 'adult' ? 'Make child' : 'Make adult'}
                          </button>
                        )}
                        {isAdult && member.user_id !== currentUser?.id && (
                          <button onClick={() => remove(member)} className="rounded-lg px-2 py-1 text-xs font-bold text-rose-600 hover:bg-rose-50">
                            Remove
                          </button>
                        )}
                      </div>
                      {isOpen && (
                        <ChildPanel
                          key={member.user_id}
                          member={member}
                          invites={invites}
                          onDone={(message) => {
                            showToast(message);
                            setOpenChildId(null);
                            reload();
                          }}
                          onError={showToast}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>

            {isAdult && (
              <section className="space-y-3">
                <h2 className="text-lg font-bold">Add someone</h2>
                <form onSubmit={create} className="space-y-2 rounded-xl border border-slate-100 p-3" aria-label="Add someone">
                  <input value={form.displayName} onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))} placeholder="Their name" required className={inputClass} />
                  <div className="flex gap-2" role="radiogroup" aria-label="Role">
                    {MEMBER_KINDS.map(({ kind, label }) => (
                      <button
                        key={kind}
                        type="button"
                        role="radio"
                        aria-checked={form.kind === kind}
                        onClick={() => setForm((f) => ({ ...f, kind }))}
                        className={`flex-1 rounded-lg border py-2 text-sm font-bold ${form.kind === kind ? 'border-primary bg-primary text-white' : 'border-slate-200 text-slate-600'}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {form.kind === 'young' ? (
                    <p className="text-xs text-slate-500">
                      Children under 13 don&rsquo;t get their own login. You manage their profile; chores, allowance and records can still be kept for them.
                    </p>
                  ) : directTeen ? (
                    <ChildLoginFields value={form} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))} idPrefix="new-child" />
                  ) : (
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                      placeholder="Their email (optional: only this email can use it)"
                      className={inputClass}
                    />
                  )}
                  {form.kind === 'teen' && (
                    <label className="flex items-start gap-2 text-xs font-semibold text-slate-600">
                      <input
                        type="checkbox"
                        checked={form.confirmed13}
                        onChange={(e) => setForm((f) => ({ ...f, confirmed13: e.target.checked }))}
                        required
                        className="mt-0.5"
                      />
                      I am their parent or guardian and confirm they are 13 or older.
                    </label>
                  )}
                  <button type="submit" className="w-full rounded-xl bg-primary py-2.5 text-sm font-bold text-white">
                    {form.kind === 'young' ? 'Add child profile' : directTeen ? 'Create child account' : 'Create invite'}
                  </button>
                </form>

                {latestCode && (
                  <div className="space-y-2 rounded-xl border border-primary/20 bg-primary/5 p-4" role="status">
                    <p className="text-sm font-semibold">Invite for {latestCode.name}. It works once and expires in 7 days.</p>
                    <p className="text-center font-mono text-2xl font-black tracking-[0.3em]" data-testid="invite-code">{latestCode.code}</p>
                    <p className="break-all text-center text-xs text-slate-500">{inviteLink(latestCode.code)}</p>
                    <button onClick={() => share(latestCode.code, latestCode.name)} className="w-full rounded-xl bg-primary py-2 text-sm font-bold text-white">
                      Share invite link
                    </button>
                  </div>
                )}

                {invites.error && <p className="text-sm font-semibold text-rose-600">{invites.error}</p>}
                {invites.invites.length > 0 && (
                  <ul className="space-y-2" aria-label="Invites">
                    {invites.invites.map((invite) => {
                      const state = inviteState(invite);
                      return (
                        <li key={invite.id} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold">{invite.display_name} <span className="text-xs font-medium capitalize text-slate-400">· {invite.role}</span></p>
                            <p className="font-mono text-xs tracking-widest text-slate-500">{invite.code}</p>
                          </div>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${STATE_CLASS[state]}`}>{state}</span>
                          {state === 'pending' && (
                            <>
                              <button onClick={() => share(invite.code, invite.display_name)} aria-label={`Share invite for ${invite.display_name}`} className="text-primary">
                                <span className="material-symbols-outlined text-lg">share</span>
                              </button>
                              <button
                                onClick={async () => {
                                  const outcome = await invites.revokeInvite(invite.id);
                                  showToast(outcome.ok ? 'Invite revoked' : outcome.message);
                                }}
                                className="text-xs font-bold text-slate-500"
                              >
                                Revoke
                              </button>
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
