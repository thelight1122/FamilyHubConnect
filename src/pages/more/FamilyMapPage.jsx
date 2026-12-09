import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import Avatar3D from '../../components/Avatar3D';
import BackHeader from '../../components/BackHeader';
import Icon3D from '../../components/Icon3D';
import Toast from '../../components/Toast';
import { paths } from '../../config/paths';
import useAuth from '../../context/useAuth';
import useFamilyCore from '../../hooks/useFamilyCore';
import useInvites from '../../hooks/useInvites';
import useFamilyLocations from '../../hooks/useFamilyLocations';
import useToast from '../../hooks/useToast';
import { parseAvatarUrl, renderAvatarSvg } from '../../lib/avatar';

function formatRelativeTime(iso) {
  if (!iso) return 'Just now';
  const ts = new Date(iso.endsWith('Z') ? iso : `${iso.replace(' ', 'T')}Z`).getTime();
  if (Number.isNaN(ts)) return 'Just now';
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export default function FamilyMapPage() {
  const navigate = useNavigate();
  const { currentUser, role } = useAuth();
  const { locations, isLoading, error, reload, shareLocation, stopSharing } = useFamilyLocations();
  const { family, members, membership, reload: reloadFamily } = useFamilyCore();
  const invites = useInvites(role === 'adult' ? family?.id : undefined);
  const childLogins = members.filter((m) => m.role === 'child' && !m.managed);
  const [switching, setSwitching] = useState(null);

  // Adults decide whether each child's location is shared.
  const toggleChildSharing = async (child) => {
    const next = !child.location_sharing;
    if (!next && !window.confirm(`Turn off location sharing for ${child.display_name}? Their pin is removed from the map.`)) return;
    setSwitching(child.user_id);
    const outcome = await invites.setLocationSharing(child.user_id, next);
    setSwitching(null);
    if (!outcome.ok) { showToast(outcome.message); return; }
    showToast(next ? `${child.display_name}'s location will be shared while their app is open` : `Location sharing off for ${child.display_name}`);
    await reloadFamily();
    void reload();
  };
  const [toast, showToast] = useToast();
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [label, setLabel] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);

  const selected = useMemo(() => {
    if (locations.length === 0) return null;
    return locations.find((loc) => loc.user_id === selectedUserId) ?? locations[0];
  }, [locations, selectedUserId]);

  const myLocation = useMemo(
    () => locations.find((loc) => loc.user_id === currentUser?.id) ?? null,
    [locations, currentUser?.id]
  );

  // Initialize & clean up Leaflet map whenever locations exist
  useEffect(() => {
    if (locations.length === 0 || !mapContainerRef.current) {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markersLayerRef.current = null;
      }
      return undefined;
    }

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        zoomControl: true,
        attributionControl: true,
      });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(map);
      markersLayerRef.current = L.layerGroup().addTo(map);
      mapInstanceRef.current = map;
    }

    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    layer.clearLayers();

    const bounds = [];
    locations.forEach((loc, idx) => {
      const isSelected = selected?.user_id === loc.user_id;
      const recipe = parseAvatarUrl(loc.avatar_url, loc.user_id || loc.display_name);
      const avatarSvg = renderAvatarSvg(recipe, `map-${idx}-${loc.user_id.slice(0, 6)}`);
      const shortName = escapeHtml(loc.display_name.split(' ')[0] || loc.display_name);

      const html = `
        <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-92%);cursor:pointer;">
          <div style="width:${isSelected ? 54 : 46}px;height:${isSelected ? 54 : 46}px;border-radius:9999px;border:3px solid ${isSelected ? '#2563eb' : '#ffffff'};box-shadow:0 6px 16px rgba(15,23,42,0.28);overflow:hidden;background:#fff;">
            ${avatarSvg}
          </div>
          <span style="margin-top:3px;padding:2px 8px;border-radius:9999px;background:${isSelected ? '#2563eb' : '#0f172a'};color:#fff;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.25);">
            ${shortName}
          </span>
        </div>
      `;

      const icon = L.divIcon({
        className: 'fhc-avatar-map-pin',
        html,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([loc.latitude, loc.longitude], { icon });
      marker.on('click', () => setSelectedUserId(loc.user_id));
      marker.addTo(layer);
      bounds.push([loc.latitude, loc.longitude]);
    });

    if (bounds.length === 1) {
      map.setView(bounds[0], 15);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [55, 55], maxZoom: 15 });
    }

    return undefined;
  }, [locations, selected?.user_id]);

  // Pan smoothly when user clicks a family member card below the map
  useEffect(() => {
    if (!mapInstanceRef.current || !selected) return;
    if (selectedUserId) {
      mapInstanceRef.current.panTo([selected.latitude, selected.longitude], { animate: true });
    }
  }, [selected, selectedUserId]);

  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  const handleShareMyLocation = () => {
    if (!('geolocation' in navigator)) {
      showToast('Your browser does not support GPS location.');
      return;
    }
    setIsUpdating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const result = await shareLocation({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy_m: pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null,
          label: label.trim(),
        });
        setIsUpdating(false);
        if (result.ok) {
          setSelectedUserId(currentUser?.id ?? null);
          showToast('Location updated');
        } else {
          showToast(result.message);
        }
      },
      (geoErr) => {
        setIsUpdating(false);
        showToast(geoErr.code === 1 ? 'Location permission denied.' : 'Could not get your GPS location.');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }
    );
  };

  const handleStopSharing = async () => {
    setIsUpdating(true);
    const result = await stopSharing();
    setIsUpdating(false);
    showToast(result.ok ? 'Location sharing paused' : result.message);
  };

  return (
    <div className="min-h-screen bg-[#fffbf5] pb-24">
      <Toast message={toast} />
      <BackHeader title="Family Map" />

      <div className="max-w-3xl mx-auto px-4 pt-4 space-y-4">
        {/* Interactive Multi-Pin Avatar Map Card */}
        <div className="playful-card overflow-hidden">
          {locations.length > 0 ? (
            <>
              <div ref={mapContainerRef} className="w-full h-80 z-0" />
              {selected && (
                <div className="px-4 py-3 flex items-center justify-between bg-amber-50/50 border-t border-amber-100">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar3D
                      avatarUrl={selected.avatar_url}
                      seed={selected.user_id}
                      name={selected.display_name}
                      sizeClass="size-10"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-black text-slate-800 truncate">
                        {selected.display_name}
                        {selected.label ? ` — ${selected.label}` : ''}
                      </p>
                      <p className="text-xs font-semibold text-slate-500">
                        Updated {formatRelativeTime(selected.updated_at)}
                        {selected.accuracy_m ? ` · ±${selected.accuracy_m}m` : ''}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="h-60 flex flex-col items-center justify-center text-center p-6 bg-gradient-to-br from-emerald-50 via-white to-sky-50">
              <Icon3D name="map" sizeClass="size-16" animate className="mb-3" />
              <p className="text-base font-black text-slate-800">No family pins shared yet</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">
                Tap &quot;Share My Location&quot; below to check in on the family map.
              </p>
            </div>
          )}
        </div>

        {/* Check-in Controls: adults share their own location. */}
        {role === 'adult' ? (<>
        <div className="playful-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-black text-slate-800">Your Location Check-In</h2>
              <button
                type="button"
                onClick={() => navigate(paths.moreAvatar)}
                className="text-[11px] font-extrabold text-violet-600 bg-violet-50 px-2.5 py-0.5 rounded-full hover:bg-violet-100"
              >
                Edit my avatar
              </button>
            </div>
            <button
              type="button"
              onClick={() => void reload()}
              className="text-xs font-extrabold text-primary hover:underline"
            >
              {isLoading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Optional place note (e.g. Home, Work, Soccer)"
            maxLength={120}
            className="w-full rounded-xl border-2 border-slate-200 px-3 py-2.5 text-sm font-semibold outline-none focus:border-primary"
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={isUpdating}
              onClick={handleShareMyLocation}
              className="flex-1 rounded-2xl bg-primary text-white font-black py-3.5 text-sm disabled:opacity-60 flex items-center justify-center gap-2 pixar-btn"
            >
              <span className="material-symbols-outlined text-lg">my_location</span>
              {isUpdating ? 'Locating…' : 'Share My Location'}
            </button>
            {myLocation && (
              <button
                type="button"
                disabled={isUpdating}
                onClick={handleStopSharing}
                className="rounded-2xl border-2 border-rose-200 bg-rose-50 text-rose-700 font-black px-4 py-3.5 text-sm disabled:opacity-60"
              >
                Stop Sharing
              </button>
            )}
          </div>
          {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
        </div>

        {/* Adults: each child's location sharing. */}
        {childLogins.length > 0 && (
          <div className="playful-card p-4 space-y-3">
            <h2 className="text-sm font-black text-slate-800">Children's Location Sharing</h2>
            <p className="text-xs font-semibold text-slate-500">
              When on, a child's app shares where they are while Family Hub is open on their device. Only adults can change this.
            </p>
            <ul className="space-y-2">
              {childLogins.map((child) => (
                <li key={child.user_id} className="flex items-center justify-between gap-3">
                  <span className="text-sm font-bold text-slate-800">{child.display_name}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(child.location_sharing)}
                    aria-label={`Share ${child.display_name}'s location`}
                    disabled={switching === child.user_id}
                    onClick={() => toggleChildSharing(child)}
                    className={`relative h-7 w-12 rounded-full transition-colors disabled:opacity-60 ${child.location_sharing ? 'bg-emerald-500' : 'bg-slate-300'}`}
                  >
                    <span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-all ${child.location_sharing ? 'left-[22px]' : 'left-0.5'}`} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        </>) : (
          <div className="playful-card p-4">
            <h2 className="text-sm font-black text-slate-800">Your Location</h2>
            <p className="mt-1 text-xs font-semibold text-slate-500">
              {membership?.location_sharing
                ? 'Your adults have turned on location sharing. Family Hub shares where you are while it is open.'
                : 'Location sharing is off. Your adults decide when it is on.'}
            </p>
          </div>
        )}

        {/* Family Members List */}
        <div className="playful-card p-4">
          <h2 className="text-sm font-black text-slate-800 mb-3">
            Family Pins on Map ({locations.length})
          </h2>
          {locations.length === 0 ? (
            <p className="text-xs font-semibold text-slate-400">Family members who share their location will appear here with their custom avatar.</p>
          ) : (
            <div className="space-y-2">
              {locations.map((loc) => {
                const isSelected = selected?.user_id === loc.user_id;
                return (
                  <button
                    key={loc.user_id}
                    type="button"
                    onClick={() => setSelectedUserId(loc.user_id)}
                    className={`w-full flex items-center justify-between p-3 rounded-2xl border-2 text-left transition-all ${
                      isSelected ? 'border-primary bg-blue-50/70' : 'border-slate-100 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Avatar3D
                        avatarUrl={loc.avatar_url}
                        seed={loc.user_id}
                        name={loc.display_name}
                        sizeClass="size-11"
                      />
                      <div>
                        <p className="text-sm font-black text-slate-800">
                          {loc.display_name}
                          {loc.user_id === currentUser?.id ? ' (You)' : ''}
                        </p>
                        <p className="text-xs font-semibold text-slate-500">
                          {loc.label || `${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}`}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-slate-400">
                      {formatRelativeTime(loc.updated_at)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
