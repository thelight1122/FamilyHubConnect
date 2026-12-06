import { useCallback, useEffect, useState } from 'react';
import useAuth from '../context/useAuth';
import { apiRequest } from '../lib/apiClient';
import { failed, type LiveResult } from './liveResult';

export function useApiModule<T>(endpoint: string, initialData: T, enabled: boolean) {
  const { apiAuthEnabled, csrfToken } = useAuth();
  const active = Boolean(apiAuthEnabled && enabled);
  const [data, setData] = useState<T>(initialData);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!active) return;
    try {
      const res = await apiRequest<T>(endpoint);
      if (!res.ok) {
        setError(res.data.message ?? 'Could not load data.');
        return;
      }
      setData(res.data);
      setError(null);
    } catch {
      setError('Could not load data.');
    }
  }, [active, endpoint]);

  // Initial load; state is only set from the request's callbacks, and a
  // response that arrives after the inputs change is dropped.
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    apiRequest<T>(endpoint)
      .then((res) => {
        if (cancelled) return;
        if (!res.ok) {
          setError(res.data.message ?? 'Could not load data.');
          return;
        }
        setData(res.data);
        setError(null);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load data.');
      });
    return () => {
      cancelled = true;
    };
  }, [active, endpoint]);

  const post = useCallback(
    async (path: string, body: unknown): Promise<LiveResult> => {
      if (!active) return failed('Sign in to a live family first.');
      const res = await apiRequest(path, { method: 'POST', body, csrfToken });
      if (!res.ok) return failed(res.data.message ?? 'Could not save.');
      await reload();
      return { ok: true };
    },
    [active, csrfToken, reload]
  );

  return { active, data, error, reload, post };
}
