import { useCallback, useEffect, useState } from 'react';
import useAuth from '../context/useAuth';
import { apiRequest } from '../lib/apiClient';
import { failed, type LiveResult } from './liveResult';

export interface FamilyMemberLocation {
  user_id: string;
  display_name: string;
  role: 'adult' | 'child';
  avatar_url?: string;
  latitude: number;
  longitude: number;
  accuracy_m: number | null;
  label: string;
  updated_at: string;
}

export default function useFamilyLocations() {
  const { apiAuthEnabled, currentUser, csrfToken } = useAuth();
  const [locations, setLocations] = useState<FamilyMemberLocation[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadLocations = useCallback(async () => {
    if (!apiAuthEnabled || !currentUser?.id) return;
    setIsLoading(true);
    try {
      const { ok, data } = await apiRequest<{ locations: FamilyMemberLocation[] }>('/api/family/locations');
      if (!ok) {
        setError(data.message ?? 'Could not load family locations.');
        return;
      }
      setLocations(data.locations ?? []);
      setError(null);
    } catch {
      setError('Could not load family locations.');
    } finally {
      setIsLoading(false);
    }
  }, [apiAuthEnabled, currentUser?.id]);

  useEffect(() => {
    if (!apiAuthEnabled || !currentUser?.id) return undefined;
    void loadLocations();
    const timer = window.setInterval(() => {
      void loadLocations();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [apiAuthEnabled, currentUser?.id, loadLocations]);

  const shareLocation = useCallback(
    async (coords: { latitude: number; longitude: number; accuracy_m?: number | null; label?: string }): Promise<LiveResult> => {
      if (!apiAuthEnabled) return failed('Location sharing requires a live Family Hub account.');
      const { ok, data } = await apiRequest('/api/family/locations', {
        method: 'POST',
        body: coords,
        csrfToken,
      });
      if (!ok) return failed(data.message ?? 'Could not update your location.');
      await loadLocations();
      return { ok: true };
    },
    [apiAuthEnabled, csrfToken, loadLocations]
  );

  const stopSharing = useCallback(async (): Promise<LiveResult> => {
    if (!apiAuthEnabled) return failed('Location sharing requires a live Family Hub account.');
    const { ok, data } = await apiRequest('/api/family/locations', {
      method: 'DELETE',
      csrfToken,
    });
    if (!ok) return failed(data.message ?? 'Could not stop sharing location.');
    await loadLocations();
    return { ok: true };
  }, [apiAuthEnabled, csrfToken, loadLocations]);

  return {
    locations,
    isLoading,
    error,
    reload: loadLocations,
    shareLocation,
    stopSharing,
  };
}
