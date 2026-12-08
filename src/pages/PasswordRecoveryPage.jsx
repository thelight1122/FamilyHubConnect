import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import useAuth from '../context/useAuth';
import { paths } from '../config/paths';

const inputClass = 'w-full rounded-xl border border-slate-300 px-4 py-3 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20';
const TOKEN = /^[a-f0-9]{64}$/;

// /forgot-password asks for an email and sends a reset link.
// /reset-password?token=… sets a new password from that link.
export default function PasswordRecoveryPage() {
  const reset = useLocation().pathname === '/reset-password';
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const navigate = useNavigate();
  const { apiAuthEnabled, requestPasswordReset, updateRecoveredPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [linkRejected, setLinkRejected] = useState(false);

  const available = apiAuthEnabled;
  const expired = reset && (!TOKEN.test(token) || linkRejected);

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
      const result = reset ? await updateRecoveredPassword(password, token) : await requestPasswordReset(email);
      if (!result.ok) {
        if (reset && /link/i.test(result.message)) setLinkRejected(true);
        setError(result.message);
        return;
      }
      if (reset) navigate(paths.login, { replace: true, state: { notice: 'Your password has been changed. Sign in with the new password.' } });
      else setSent(true);
    } finally {
      setPending(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md space-y-5 rounded-2xl bg-white p-6 shadow-lg">
        <h1 className="text-2xl font-bold text-slate-900">{reset ? 'Choose a new password' : 'Reset your password'}</h1>
        {!available && <p role="status">Password reset by email is not available in this preview. Ask a family adult to reset it.</p>}
        {available && !reset && !sent && <p className="text-sm text-slate-600">Enter the email address you sign in with. Children who sign in with a username can ask a family adult to reset their password.</p>}
        {available && expired && (
          <p role="alert">This reset link is missing, already used, or expired. <Link className="font-semibold text-primary underline" to="/forgot-password">Request a new reset email</Link>.</p>
        )}
        {sent ? (
          <p role="status">If an account uses that email address, you will receive a password reset link within a few minutes. It works once, for one hour. Check your inbox and spam folder.</p>
        ) : available && !expired && (
          <form onSubmit={submit} className="space-y-4">
            {reset ? (
              <>
                <label className="block space-y-2 text-sm font-semibold">New password
                  <input className={inputClass} type="password" autoComplete="new-password" minLength={8} required value={password} disabled={pending} onChange={(event) => setPassword(event.target.value)} />
                </label>
                <p className="text-sm text-slate-600">Use at least 8 characters. You will be signed out on every device.</p>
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
