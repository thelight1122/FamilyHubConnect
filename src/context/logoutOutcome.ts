// F003 remediation (Codex audit AUDIT-FAMILYHUB-CODEX-20261210T012114Z).
//
// The old logout() swallowed the server result and cleared local auth state
// unconditionally, so the UI claimed a sign-out even when the server session /
// HttpOnly cookie was still live (a refresh then restored the session — a real
// risk on a shared device or in Child mode). This module makes the outcome of
// the server logout call explicit so the hook and its callers can distinguish a
// *confirmed* server sign-out from merely hiding the session locally, and never
// claim sign-out until the server confirms it.
//
// Server contract (POST /api/auth/logout, see api/index.php):
//   - 200 { ok: true } when the session was deleted AND when there was no
//     session at all (idempotent already-signed-out / expired-session case) —
//     the cookie is cleared either way, so this is a confirmed sign-out.
//   - 403 { error: 'child_mode' } — an adult must leave Child mode first; the
//     session is still fully live.
//   - 403 (CSRF) / 5xx / network failure — the session may still be live.
//
// In every non-confirmed case the session can still be valid, so we must NOT
// clear local state (that would hide an active session on a shared device) and
// must NOT report success.

export interface LogoutServerResult {
  ok: boolean;
  status: number;
  data: { error?: string; message?: string };
}

export interface LogoutOutcome {
  /** True only when the server confirmed sign-out; drives caller navigation. */
  ok: boolean;
  /** Alias of ok: the server actually ended (or had no) session. */
  confirmed: boolean;
  /** Whether it is safe to clear local auth state. Only on a confirmed sign-out. */
  clearLocal: boolean;
  /** Machine-readable reason when not confirmed (e.g. 'child_mode', 'network'). */
  reason?: string;
  /** Human-readable message for the caller to surface when not confirmed. */
  message?: string;
}

const CONFIRMED: LogoutOutcome = { ok: true, confirmed: true, clearLocal: true };

/** Interpret the server's response to the logout request. */
export function interpretLogoutResponse(result: LogoutServerResult): LogoutOutcome {
  if (result.ok) {
    // 2xx and ok !== false: session deleted, or there was none. Either way the
    // server cleared the cookie — a confirmed sign-out (idempotent).
    return { ...CONFIRMED };
  }
  // The server refused or errored. The session is (or may be) still live.
  return {
    ok: false,
    confirmed: false,
    clearLocal: false,
    reason: result.data?.error || `http_${result.status}`,
    message:
      result.data?.message ||
      (result.data?.error === 'child_mode'
        ? 'An adult needs to leave Child mode first.'
        : 'Could not sign out. Please try again.'),
  };
}

/** The logout request never reached the server. Treat as unconfirmed. */
export function logoutNetworkFailure(): LogoutOutcome {
  return {
    ok: false,
    confirmed: false,
    clearLocal: false,
    reason: 'network',
    message: 'Could not reach the server to sign out. Check your connection and try again.',
  };
}
