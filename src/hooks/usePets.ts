import { useApiModule } from './useApiModule';

export interface Pet { id: string; name: string; species: string | null; birth_date: string | null; weight_kg: number | null }
interface Feeding { id: string; pet_id: string; label: string; time_of_day: string; scheduled_time?: string }
interface Walk { id: string; pet_id: string; walked_by: string | null; walker_id?: string; walked_at: string; minutes: number | null; distance_km: number | null }
interface Appointment { id: string; pet_id: string; scheduled_at: string; starts_at?: string; reason: string | null }

export default function usePets(familyId: string | undefined) {
  const api = useApiModule<{ pets: Pet[]; feedings: Feeding[]; walks: Walk[]; appointments: Appointment[] }>(
    '/api/family/pets',
    { pets: [], feedings: [], walks: [], appointments: [] },
    Boolean(familyId)
  );

  return {
    pets: api.data.pets ?? [],
    feedings: (api.data.feedings ?? []).map((f) => ({ ...f, time_of_day: f.scheduled_time ?? f.time_of_day })),
    walks: (api.data.walks ?? []).map((w) => ({ ...w, walked_by: w.walker_id ?? w.walked_by })),
    appointments: (api.data.appointments ?? []).map((a) => ({ ...a, scheduled_at: a.starts_at ?? a.scheduled_at })),
    live: api.active,
    error: api.error,
    addPet: (pet: { name: string; species: string; birthDate: string; weightKg: string }) =>
      api.post('/api/family/pets', pet),
    addFeeding: (petId: string, label: string, time: string) =>
      api.post('/api/family/pets/feeding', { petId, label, time }),
    logWalk: (petId: string, minutes: number, km: number | null) =>
      api.post('/api/family/pets/walk', { petId, minutes, km }),
    addAppointment: (petId: string, when: string, reason: string) =>
      api.post('/api/family/pets/appointment', { petId, when, reason }),
  };
}
