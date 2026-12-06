import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import useAuth from '../context/useAuth';
import { paths } from '../config/paths';

const inputClass = 'w-full rounded-xl border border-slate-300 px-4 py-3 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20';

export default function PasswordRecoveryPage() {
  const reset = useLocation().pathname === '/reset-password';
  const navigate = useNavigate();
  const { authReady, passwordRecovery, supabaseAuthEnabled, requestPasswordReset, updateRecoveredPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    if (pending) return;
    setError('');
    if (reset && password !== confirmation) {
      setError('The passwords do not match. Enter the same password twice.');
      return;
    }
    setPending(true);
    try {
      const result = reset ? await updateRecoveredPassword(password) : await requestPasswordReset(email);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      if (reset) navigate(paths.dashboard, { replace: true });
      else setSent(true);
    } finally {
      setPending(false);
    }
  };

  const expired = reset && authReady && !passwordRecovery;
  const available = supabaseAuthEnabled && (!reset || (authReady && passwordRecovery));

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md space-y-5 rounded-2xl bg-white p-6 shadow-lg">
        <h1 className="text-2xl font-bold text-slate-900">{reset ? 'Choose a new password' : 'Reset your password'}</h1>
        {!supabaseAuthEnabled && <p role="status">Password recovery needs a configured sign-in service.</p>}
        {reset && !authReady && <p role="status">Checking your recovery link…</p>}
        {expired && <p role="alert">This recovery link is missing or expired. <Link className="font-semibold text-primary underline" to="/forgot-password">Request a new reset email</Link>.</p>}
        {sent ? (
          <p role="status">If an account uses that email address, you will receive a password reset link. Check your inbox and spam folder.</p>
        ) : available && (
          <form onSubmit={submit} className="space-y-4">
            {reset ? (
              <>
                <label className="block space-y-2 text-sm font-semibold">New password
                  <input className={inputClass} type="password" autoComplete="new-password" minLength={8} required value={password} disabled={pending} onChange={(event) => setPassword(event.target.value)} />
                </label>
                <p className="text-sm text-slate-600">Use at least 8 characters.</p>
                <label className="block space-y-2 text-sm font-semibold">Confirm new password
                  <input className={inputClass} type="password" autoComplete="new-password" minLength={8} required value={confirmation} disabled={pending} onChange={(event) => setConfirmation(event.target.value)} />
                </label>
              </>
            ) : (
              <label className="block space-y-2 text-sm font-semibold">Email address
                <input className={inputClass} type="email" autoComplete="email" required value={email} disabled={pending} onChange={(event) => setEmail(event.target.value)} />
              </label>
            )}
            {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
            <button type="submit" disabled={pending} className="w-full rounded-xl bg-primary px-4 py-3 font-bold text-white disabled:opacity-50">
              {pending ? (reset ? 'Updating password…' : 'Sending reset email…') : (reset ? 'Update password' : 'Send reset email')}
            </button>
          </form>
        )}
        <Link to={paths.login} className="inline-block text-sm font-semibold text-primary underline">Back to sign in</Link>
      </div>
    </main>
  );
}
