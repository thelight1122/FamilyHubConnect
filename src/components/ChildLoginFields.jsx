import { USERNAME_PATTERN } from '../hooks/useInvites';

const inputClass = 'w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm';

// The sign-in details an adult chooses for a child 13+: a username (children
// often have no email), an optional email, and a starting password.
// value: { username, email, password }; onChange receives a patch.
export default function ChildLoginFields({ value, onChange, idPrefix = 'child' }) {
  return (
    <>
      <input
        id={`${idPrefix}-username`}
        value={value.username}
        onChange={(e) => onChange({ username: e.target.value.toLowerCase() })}
        placeholder="Username they will sign in with"
        aria-label="Child's username"
        required
        pattern={USERNAME_PATTERN}
        title="3 to 30 letters, numbers, dots, dashes or underscores, no spaces"
        autoCapitalize="none"
        autoComplete="off"
        className={inputClass}
      />
      <input
        id={`${idPrefix}-email`}
        type="email"
        value={value.email}
        onChange={(e) => onChange({ email: e.target.value })}
        placeholder="Their email (optional)"
        aria-label="Child's email (optional)"
        autoComplete="off"
        className={inputClass}
      />
      <input
        id={`${idPrefix}-password`}
        type="password"
        value={value.password}
        onChange={(e) => onChange({ password: e.target.value })}
        placeholder="Password for them (at least 8 characters)"
        aria-label="Child's password"
        required
        minLength={8}
        autoComplete="new-password"
        className={inputClass}
      />
      <p className="text-xs text-slate-500">
        They sign in with their username (or email, if given) and this password. Tell them both.
      </p>
    </>
  );
}
