export type AuthMode = 'mock' | 'api' | 'supabase' | 'unconfigured';

const isDevelopment = import.meta.env.DEV;
const mockAuthFlag = import.meta.env.VITE_ENABLE_MOCK_AUTH;
const authProvider = import.meta.env.VITE_AUTH_PROVIDER ?? '';
const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
// A non-https value (the release script sets 'none') means Supabase is off.
const rawSupabaseUrl = import.meta.env.VITE_SUPABASE_URL ?? '';
const supabaseUrl = rawSupabaseUrl.startsWith('https://') ? rawSupabaseUrl : '';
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
