export type AuthMode = 'mock' | 'api' | 'supabase' | 'unconfigured';

const isDevelopment = import.meta.env.DEV;
const mockAuthFlag = import.meta.env.VITE_ENABLE_MOCK_AUTH;
const authProvider = import.meta.env.VITE_AUTH_PROVIDER ?? '';
const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
// A value that is not an http(s) URL (the release script sets 'none') means
// Supabase is off. Local test stacks use http://127.0.0.1, so allow http too.
const rawSupabaseUrl = import.meta.env.VITE_SUPABASE_URL ?? '';
const supabaseUrl = /^https?:\/\//.test(rawSupabaseUrl) ? rawSupabaseUrl : '';
const supabaseAnonKey = supabaseUrl ? (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '') : '';
const mockAuthEnabled = isDevelopment || mockAuthFlag === 'true';
const apiConfigured = authProvider === 'api' || Boolean(apiBaseUrl);
const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const runtimeConfig = Object.freeze({
  apiBaseUrl,
  supabaseUrl,
  supabaseAnonKey,
  apiConfigured,
  supabaseConfigured,
  isDevelopment,
  mockAuthEnabled,
  authMode: (mockAuthEnabled ? 'mock' : apiConfigured ? 'api' : supabaseConfigured ? 'supabase' : 'unconfigured') as AuthMode,
});
