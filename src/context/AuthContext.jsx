import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AuthContext from './auth-context';
import { runtimeConfig } from '../config/runtime';
import { supabase } from '../lib/supabase';

const getRoleFromUser = (user, fallbackRole = 'adult') =>
  (user?.family_role ?? user?.user_metadata?.family_role) === 'child' ? 'child' : fallbackRole;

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

const recoveryKey = 'fhc_password_recovery';
const recoveryIsActive = (user) => {
  try {
    const recovery = JSON.parse(sessionStorage.getItem(recoveryKey) || 'null');
    return Boolean(user && recovery?.userId === user.id && recovery.expiresAt > Date.now());
  } catch {
    return false;
  }
};

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const [isLoggedIn, setIsLoggedIn] = useState(() => localStorage.getItem('fhc_logged_in') === 'true');
  const [role, setRole] = useState(() => localStorage.getItem('fhc_user_role') || null);
  const [sessionUser, setSessionUser] = useState(null);
  const [csrfToken, setCsrfToken] = useState(null);
  const [authReady, setAuthReady] = useState(runtimeConfig.authMode !== 'supabase' && runtimeConfig.authMode !== 'api');
  const [passwordRecovery, setPasswordRecovery] = useState(false);

  useEffect(() => {
    if (runtimeConfig.authMode !== 'api') return undefined;

    let isMounted = true;
    apiJson('/api/auth/me')
      .then(({ ok, data }) => {
        if (!isMounted) return;
        const user = ok ? (data.user ?? null) : null;
        const nextRole = getRoleFromUser(user, localStorage.getItem('fhc_user_role') || 'adult');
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

  useEffect(() => {
    if (runtimeConfig.authMode !== 'supabase' || !supabase) return undefined;

    let isMounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!isMounted) return;
      const user = data.session?.user ?? null;
      const nextRole = getRoleFromUser(user, localStorage.getItem('fhc_user_role') || 'adult');
      const recovering = recoveryIsActive(user);

      setSessionUser(user);
      setRole(user ? nextRole : null);
      setPasswordRecovery(recovering);
      setIsLoggedIn(Boolean(user) && !recovering);
      setAuthReady(true);
      if (recovering) navigate('/reset-password', { replace: true });
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      const user = session?.user ?? null;
      const nextRole = getRoleFromUser(user, localStorage.getItem('fhc_user_role') || 'adult');
      if (event === 'PASSWORD_RECOVERY' && user) {
        sessionStorage.setItem(recoveryKey, JSON.stringify({ userId: user.id, expiresAt: Date.now() + 15 * 60 * 1000 }));
      }
      if (!user) sessionStorage.removeItem(recoveryKey);
      const recovering = recoveryIsActive(user);

      setSessionUser(user);
      setRole(user ? nextRole : null);
      setPasswordRecovery(recovering);
      setIsLoggedIn(Boolean(user) && !recovering);
      setAuthReady(true);
      if (recovering) navigate('/reset-password', { replace: true });

      if (user) {
        localStorage.setItem('fhc_user_role', nextRole);
      } else {
        localStorage.removeItem('fhc_logged_in');
        localStorage.removeItem('fhc_user_role');
      }
    });

    return () => {
      isMounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [navigate]);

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
        const nextRole = getRoleFromUser(data.user, selectedRole);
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

    if (runtimeConfig.authMode === 'supabase' && supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        return { ok: false, message: error.message };
      }

      const nextRole = getRoleFromUser(data.user, selectedRole);
      localStorage.setItem('fhc_user_role', nextRole);
      localStorage.removeItem('fhc_logged_in');
      setSessionUser(data.user);
      setRole(nextRole);
      setIsLoggedIn(Boolean(data.user));
      return { ok: Boolean(data.user) };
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
  const signUp = useCallback(async ({ email, password, displayName, redirectTo }) => {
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

    if (runtimeConfig.authMode !== 'supabase' || !supabase) {
      return { ok: false, message: 'Sign-up needs a live Supabase project.' };
    }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName }, emailRedirectTo: redirectTo },
    });
    if (error) return { ok: false, message: error.message };
    return { ok: true, needsConfirmation: !data.session };
  }, []);

  const requestPasswordReset = useCallback(async (email) => {
    if (runtimeConfig.authMode !== 'supabase' || !supabase) {
      return { ok: false, message: 'Password recovery needs a configured sign-in service.' };
    }
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      return error ? { ok: false, message: 'Could not send the reset email. Wait a moment and try again.' } : { ok: true };
    } catch {
      return { ok: false, message: 'Could not reach the sign-in service. Check your connection and try again.' };
    }
  }, []);

  const updateRecoveredPassword = useCallback(async (password) => {
    if (!supabase || !passwordRecovery || !recoveryIsActive(sessionUser)) {
      return { ok: false, message: 'This recovery session has expired. Request a new reset email.' };
    }
    if (password.length < 8) return { ok: false, message: 'Use at least 8 characters for your new password.' };
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) return { ok: false, message: 'Could not update the password. Choose a different password or request a new reset email.' };
      sessionStorage.removeItem(recoveryKey);
      setPasswordRecovery(false);
      setIsLoggedIn(true);
      return { ok: true };
    } catch {
      return { ok: false, message: 'Could not update the password. Check your connection and try again.' };
    }
  }, [passwordRecovery, sessionUser]);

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

    if (runtimeConfig.authMode !== 'supabase' || !supabase) return;
    const { data } = await supabase.auth.updateUser({ data: { family_role: familyRole } });
    if (data?.user) {
      localStorage.setItem('fhc_user_role', familyRole);
      setSessionUser(data.user);
      setRole(familyRole);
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

  const logout = useCallback(async () => { 
    if (runtimeConfig.authMode === 'api') {
      await apiJson('/api/auth/logout', { method: 'POST', csrfToken }).catch(() => {});
    } else if (runtimeConfig.authMode === 'supabase' && supabase) {
      await supabase.auth.signOut();
    }

    localStorage.removeItem('fhc_logged_in'); 
    sessionStorage.removeItem(recoveryKey);
    setPasswordRecovery(false);
    localStorage.removeItem('fhc_user_role');
    setCsrfToken(null);
    setSessionUser(null);
    setRole(null);
    setIsLoggedIn(false); 
  }, [csrfToken]);

  const contextValue = useMemo(() => ({
    authReady,
    passwordRecovery,
    authMode: runtimeConfig.authMode,
    isLoggedIn, 
    login, 
    requestPasswordReset,
    updateRecoveredPassword,
    signUp,
    setFamilyRole,
    saveAvatar,
    logout, 
    currentUser, 
    role,
    mockAuthEnabled: runtimeConfig.mockAuthEnabled,
    apiAuthEnabled: runtimeConfig.authMode === 'api',
    liveAuthEnabled: runtimeConfig.authMode === 'api' || runtimeConfig.authMode === 'supabase',
    supabaseAuthEnabled: runtimeConfig.authMode === 'supabase',
    csrfToken,
  }), [authReady, passwordRecovery, isLoggedIn, login, requestPasswordReset, updateRecoveredPassword, signUp, setFamilyRole, saveAvatar, logout, currentUser, role, csrfToken]);

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}
