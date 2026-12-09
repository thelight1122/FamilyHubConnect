import { useState } from 'react';
import useAuth from '../context/useAuth';

// Shown on every screen while an adult has handed the phone to a child.
// Leaving needs the adult's password, checked by the server.
export default function ChildModeBanner() {
  const { childMode, currentUser, exitChildMode } = useAuth();
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!childMode) return null;

  const close = () => {
    setAsking(false);
    setPassword('');
    setError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const outcome = await exitChildMode(password);
    setBusy(false);
    if (!outcome.ok) {
      setError(outcome.message);
      setPassword('');
    }
  };

  return (
    <>
      <div className="sticky top-0 z-[110] flex items-center gap-2 bg-violet-600 px-4 py-2 text-white shadow">
        <span className="material-symbols-outlined text-lg">child_care</span>
        <p className="min-w-0 flex-1 truncate text-xs font-bold">
          Child mode: {currentUser?.name} is using {childMode.adult_name}'s phone
        </p>
        <button
          type="button"
          onClick={() => setAsking(true)}
          className="shrink-0 rounded-full bg-white/20 px-3 py-1 text-xs font-black hover:bg-white/30"
        >
          Adult: exit
        </button>
      </div>

      {asking && (
        <div className="fixed inset-0 z-[130] flex items-end justify-center sm:items-center" onClick={close}>
          <div className="absolute inset-0 bg-black/50" />
          <form
            onSubmit={submit}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-sm space-y-3 rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl"
          >
            <h2 className="text-lg font-black text-slate-900">Leave Child mode</h2>
            <p className="text-sm text-slate-600">{childMode.adult_name}, enter your password to switch back to your account.</p>
            <input
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Your password"
              className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
            />
            {error && (
              <p className="text-sm font-semibold text-rose-600" role="alert">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy || !password}
                className="flex-1 rounded-lg bg-primary py-2.5 text-sm font-black text-white disabled:opacity-50"
              >
                {busy ? 'Checking…' : 'Switch back'}
              </button>
              <button type="button" onClick={close} className="rounded-lg border border-slate-200 px-4 text-sm font-bold text-slate-600">
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
