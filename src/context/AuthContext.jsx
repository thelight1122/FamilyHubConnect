import { useCallback, useEffect, useMemo, useState } from 'react';
import AuthContext from './auth-context';
import { runtimeConfig } from '../config/runtime';
import { interpretLogoutResponse, logoutNetworkFailure } from './logoutOutcome';

// The account decides the role, never the sign-in screen: an adult who once
// signed in as "child" was locked out of adult-only pages (Governance,
// Transparency). The fallback is only for mock auth, which has no account.
const getRoleFromUser = (user, fallbackRole = 'adult') => {
  const stored = user?.family_role ?? user?.user_metadata?.family_role;
  if (stored === 'child' || stored === 'adult') return stored;
  return user ? 'adult' : fallbackRole;
};

const getDisplayName = (role, user) =>
  user?.display_name || user?.user_metadata?.display_name || user?.email || (role === 'adult' ? 'Adult' : 'Child');

const apiUrl = (path) => `${runtimeConfig.apiBaseUrl}${path}`;

async function apiJson(path, { method = 'GET', body, csrfToken } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
  const response = await fetch(apiUrl(path), {
    method,
    credentials: 'include',
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok && data.ok !== false, status: response.status, data };
}

export function AuthProvider({ children }) {
  const [isLoggedIn, setIsLoggedIn] = useState(() => localStorage.getItem('fhc_logged_in') === 'true');
  const [role, setRole] = useState(() => localStorage.getItem('fhc_user_role') || null);
  const [sessionUser, setSessionUser] = useState(null);
  const [csrfToken, setCsrfToken] = useState(null);
  const [authReady, setAuthReady] = useState(runtimeConfig.authMode !== 'api');

  useEffect(() => {
    if (runtimeConfig.authMode !== 'api') return undefined;

    let isMounted = true;
    apiJson('/api/auth/me')
      .then(({ ok, data }) => {
        if (!isMounted) return;
        const user = ok ? (data.user ?? null) : null;
        const nextRole = getRoleFromUser(user);
        setCsrfToken(ok ? (data.csrf_token ?? null) : null);
        setSessionUser(user);
        setRole(user ? nextRole : null);
        setIsLoggedIn(Boolean(user));
        setAuthReady(true);
        if (user) {
          localStorage.setItem('fhc_user_role', nextRole);
        } else {
          localStorage.removeItem('fhc_logged_in');
          localStorage.removeItem('fhc_user_role');
        }
      })
      .catch(() => {
        if (!isMounted) return;
        setSessionUser(null);
        setCsrfToken(null);
        setRole(null);
        setIsLoggedIn(false);
        setAuthReady(true);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const currentUser = useMemo(() => {
    if (!isLoggedIn) return null;

    return {
      id: sessionUser?.id ?? 'user-1',
      email: sessionUser?.email ?? null,
      name: getDisplayName(role, sessionUser),
      role: role,
      avatar: sessionUser?.avatar_url ?? sessionUser?.user_metadata?.avatar_url ?? '',
    };
  }, [isLoggedIn, role, sessionUser]);

  const login = useCallback(async ({ email, password, role: selectedRole = 'adult' } = {}) => {
    if (runtimeConfig.authMode === 'api') {
      try {
        const { ok, data } = await apiJson('/api/auth/login', { method: 'POST', body: { email, password } });
        if (!ok || !data.user) {
          return { ok: false, message: data.message || 'Invalid email or password.' };
        }
        const nextRole = getRoleFromUser(data.user);
        localStorage.setItem('fhc_user_role', nextRole);
        localStorage.removeItem('fhc_logged_in');
        setCsrfToken(data.csrf_token ?? null);
        setSessionUser(data.user);
        setRole(nextRole);
        setIsLoggedIn(true);
        return { ok: true };
      } catch {
        return { ok: false, message: 'Could not reach the sign-in service. Check your connection and try again.' };
      }
    }

    if (!runtimeConfig.mockAuthEnabled) {
      return { ok: false, message: 'Sign-in is not configured for this deployment yet.' };
    }

    localStorage.setItem('fhc_logged_in', 'true'); 
    localStorage.setItem('fhc_user_role', selectedRole);
    setSessionUser(null);
    setRole(selectedRole);
    setIsLoggedIn(true); 
    return { ok: true };
  }, []);
  
  // Creates an account. When the project requires email confirmation there is
  // no session yet: the person confirms by email, then signs in.
  const signUp = useCallback(async ({ email, password, displayName }) => {
    if (runtimeConfig.authMode === 'api') {
      try {
        const { ok, data } = await apiJson('/api/auth/signup', {
          method: 'POST',
          body: { email, password, displayName },
        });
        if (!ok || !data.user) {
          return { ok: false, message: data.message || 'Could not create account.' };
        }
        const nextRole = getRoleFromUser(data.user, 'adult');
        localStorage.setItem('fhc_user_role', nextRole);
        localStorage.removeItem('fhc_logged_in');
        setCsrfToken(data.csrf_token ?? null);
        setSessionUser(data.user);
        setRole(nextRole);
        setIsLoggedIn(true);
        return { ok: true, needsConfirmation: Boolean(data.needsConfirmation) };
      } catch {
        return { ok: false, message: 'Could not reach the sign-up service. Check your connection and try again.' };
      }
    }

    return { ok: false, message: 'Sign-up is not configured for this deployment yet.' };
  }, []);

  // Password reset by email: the API emails a one-time link (/reset-password?token=…).
  // The reply is the same whether or not an account uses the address.
  const requestPasswordReset = useCallback(async (email) => {
    if (runtimeConfig.authMode !== 'api') {
      return { ok: false, message: 'Password reset by email is not available in this preview.' };
    }
    try {
      const { ok, data } = await apiJson('/api/auth/password-reset/request', { method: 'POST', body: { email: email.trim() } });
      return ok ? { ok: true } : { ok: false, message: data.message || 'Could not send the reset email. Try again.' };
    } catch {
      return { ok: false, message: 'Could not reach the server. Check your connection and try again.' };
    }
  }, []);

  // Sets the new password from a reset link. The account is signed out
  // everywhere, so the person signs in again with the new password.
  const updateRecoveredPassword = useCallback(async (password, token) => {
    if (runtimeConfig.authMode !== 'api') {
      return { ok: false, message: 'Password reset by email is not available in this preview.' };
    }
    try {
      const { ok, data } = await apiJson('/api/auth/password-reset/confirm', { method: 'POST', body: { token, password } });
      return ok ? { ok: true } : { ok: false, message: data.message || 'Could not update the password. Try again.' };
    } catch {
      return { ok: false, message: 'Could not reach the server. Check your connection and try again.' };
    }
  }, []);

  // Records the family role on the account so the right (adult or child)
  // screens load. Access itself is decided by the database, not this value.
  const setFamilyRole = useCallback(async (familyRole) => {
    if (runtimeConfig.authMode === 'api') {
      const { ok, data } = await apiJson('/api/auth/role', {
        method: 'POST',
        body: { family_role: familyRole },
        csrfToken,
      });
      if (ok && data.user) {
        localStorage.setItem('fhc_user_role', familyRole);
        setSessionUser(data.user);
        setRole(familyRole);
      }
      return;
    }

  }, [csrfToken]);

  const saveAvatar = useCallback(async (avatarUrl) => {
    if (runtimeConfig.authMode === 'api') {
      try {
        const { ok, data } = await apiJson('/api/auth/avatar', {
          method: 'POST',
          body: { avatar_url: avatarUrl },
          csrfToken,
        });
        if (!ok || !data.user) {
          return { ok: false, message: data.message || 'Could not save avatar.' };
        }
        setSessionUser(data.user);
        return { ok: true };
      } catch {
        return { ok: false, message: 'Could not reach server to save avatar.' };
      }
    }

    if (runtimeConfig.mockAuthEnabled) {
      setSessionUser((prev) => ({ ...(prev || { id: 'user-1' }), user_metadata: { ...(prev?.user_metadata || {}), avatar_url: avatarUrl } }));
      return { ok: true };
    }

    return { ok: false, message: 'Avatar saving requires a live account.' };
  }, [csrfToken]);

  // Child mode: an adult hands the phone to an under-13 child (no login of their
  // own). The server then treats this session as the child; the adult's password
  // ends it. The page reloads so every screen starts fresh as the new person.
  const startChildMode = useCallback(async (childId) => {
    const { ok, data } = await apiJson('/api/family/child-mode/start', { method: 'POST', body: { childId }, csrfToken });
    if (!ok) return { ok: false, message: data.message || 'Could not start Child mode.' };
    localStorage.setItem('fhc_user_role', 'child');
    window.location.assign('/child/dashboard');
    return { ok: true };
  }, [csrfToken]);

  const exitChildMode = useCallback(async (password) => {
    const { ok, data } = await apiJson('/api/family/child-mode/exit', { method: 'POST', body: { password }, csrfToken });
    if (!ok) return { ok: false, message: data.message || 'Could not leave Child mode.' };
    localStorage.setItem('fhc_user_role', 'adult');
    window.location.assign('/adult/dashboard');
    return { ok: true };
  }, [csrfToken]);

  // Returns an explicit outcome (F003): { ok, confirmed, clearLocal, reason?,
  // message? }. Local auth state is cleared ONLY when the server confirms the
  // sign-out (or in non-API/mock mode). If the server refuses (e.g. Child mode),
  // errors, or is unreachable, the session may still be live, so we keep local
  // state and report the failure instead of falsely claiming sign-out.
  const logout = useCallback(async () => {
    if (runtimeConfig.authMode === 'api') {
      let outcome;
      try {
        outcome = interpretLogoutResponse(
          await apiJson('/api/auth/logout', { method: 'POST', csrfToken })
        );
      } catch {
        outcome = logoutNetworkFailure();
      }
      if (!outcome.clearLocal) return outcome;
    }

    localStorage.removeItem('fhc_logged_in');
    localStorage.removeItem('fhc_user_role');
    setCsrfToken(null);
    setSessionUser(null);
    setRole(null);
    setIsLoggedIn(false);
    return { ok: true, confirmed: true, clearLocal: true };
  }, [csrfToken]);

  const contextValue = useMemo(() => ({
    authReady,
    passwordRecovery: false,
    authMode: runtimeConfig.authMode,
    isLoggedIn, 
    login, 
    requestPasswordReset,
    updateRecoveredPassword,
    signUp,
    setFamilyRole,
    saveAvatar,
    logout, 
    childMode: sessionUser?.child_mode ?? null,
    startChildMode,
    exitChildMode,
    currentUser, 
    role,
    mockAuthEnabled: runtimeConfig.mockAuthEnabled,
    apiAuthEnabled: runtimeConfig.authMode === 'api',
    liveAuthEnabled: runtimeConfig.authMode === 'api',
    csrfToken,
  }), [authReady, isLoggedIn, login, requestPasswordReset, updateRecoveredPassword, signUp, setFamilyRole, saveAvatar, logout, sessionUser, startChildMode, exitChildMode, currentUser, role, csrfToken]);

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}
