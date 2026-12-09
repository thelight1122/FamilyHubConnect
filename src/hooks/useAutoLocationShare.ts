import { useEffect, useRef } from 'react';
import useAuth from '../context/useAuth';
import { apiRequest } from '../lib/apiClient';

const MIN_INTERVAL_MS = 5 * 60 * 1000; // at most every 5 minutes...
const MIN_MOVE_M = 150; // ...unless they have moved this far

function metersBetween(a: GeolocationCoordinates, b: GeolocationCoordinates) {
  const r = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

// A child's location, reported by the app itself while it is open, when an
// adult has turned sharing on. The child has no switch. A browser can still
// refuse location permission, and nothing is sent while the app is closed.
export default function useAutoLocationShare(enabled: boolean) {
  const { csrfToken } = useAuth();
  const last = useRef<{ at: number; coords: GeolocationCoordinates } | null>(null);

  useEffect(() => {
    if (!enabled || !csrfToken || typeof navigator === 'undefined' || !navigator.geolocation) return undefined;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const prev = last.current;
        const due = !prev || Date.now() - prev.at >= MIN_INTERVAL_MS || metersBetween(prev.coords, pos.coords) >= MIN_MOVE_M;
        if (!due) return;
        last.current = { at: Date.now(), coords: pos.coords };
        void apiRequest('/api/family/locations', {
          method: 'POST',
          body: {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy_m: pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null,
          },
          csrfToken,
        });
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 60000, timeout: 30000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [enabled, csrfToken]);
}
