export type AuthMode = 'mock' | 'api' | 'unconfigured';

const isDevelopment = import.meta.env.DEV;
const mockAuthFlag = import.meta.env.VITE_ENABLE_MOCK_AUTH;
const authProvider = import.meta.env.VITE_AUTH_PROVIDER ?? '';
const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
const mockAuthEnabled = isDevelopment || mockAuthFlag === 'true';
const apiConfigured = authProvider === 'api' || Boolean(apiBaseUrl);

export const runtimeConfig = Object.freeze({
  apiBaseUrl,
  apiConfigured,
  isDevelopment,
  mockAuthEnabled,
  authMode: (mockAuthEnabled ? 'mock' : apiConfigured ? 'api' : 'unconfigured') as AuthMode,
});
