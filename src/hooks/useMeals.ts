import { useCallback } from 'react';
import useAuth from '../context/useAuth';
import { apiRequest } from '../lib/apiClient';
import { useApiModule } from './useApiModule';
import { failed, type LiveResult } from './liveResult';

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export interface Meal { id: string; plan_date: string; slot: MealSlot; title: string; ingredients: string; notes: string }
export interface ShoppingItem {
  id: string;
  name: string;
  quantity: string;
  status: 'requested' | 'needed' | 'bought';
  added_by_user_id: string;
  added_by_name: string | null;
}

// Meal Planner and Shopping List: two weeks of meals from `from`, the family's
// list, and AI meal ideas (when the family's AI is connected).
export default function useMeals(from: string, enabled: boolean) {
  const { csrfToken } = useAuth();
  const api = useApiModule<{ meals: Meal[]; shopping: ShoppingItem[]; ai_connected: boolean }>(
    `/api/family/meals?from=${from}`,
    { meals: [], shopping: [], ai_connected: false },
    enabled
  );
  const { reload } = api;

  const del = useCallback(
    async (path: string, fallback: string): Promise<LiveResult> => {
      const res = await apiRequest(path, { method: 'DELETE', csrfToken });
      if (!res.ok) return failed(res.data.message ?? fallback);
      await reload();
      return { ok: true };
    },
    [csrfToken, reload]
  );

  const ideas = useCallback(
    async (body: { mode: 'week' | 'pantry'; ingredients?: string; notes?: string }): Promise<{ ok: true; text: string } | { ok: false; message: string }> => {
      const res = await apiRequest<{ text?: string; message?: string }>('/api/family/meals/ideas', { method: 'POST', body, csrfToken });
      if (!res.ok || !res.data.text) return { ok: false, message: res.data.message ?? 'Could not get meal ideas.' };
      return { ok: true, text: res.data.text };
    },
    [csrfToken]
  );

  return {
    meals: api.data.meals ?? [],
    shopping: api.data.shopping ?? [],
    aiConnected: Boolean(api.data.ai_connected),
    error: api.error,
    reload,
    addMeal: (meal: { date: string; slot: MealSlot; title: string; ingredients: string; notes: string }) => api.post('/api/family/meals', meal),
    removeMeal: (id: string) => del(`/api/family/meals/${id}`, 'Could not remove the meal.'),
    addItems: (names: string[], quantity = '') => api.post('/api/family/shopping', names.length === 1 ? { name: names[0], quantity } : { names }),
    approve: (id: string) => api.post(`/api/family/shopping/${id}/approve`, {}),
    setBought: (id: string, bought: boolean) => api.post(`/api/family/shopping/${id}/${bought ? 'bought' : 'unbought'}`, {}),
    removeItem: (id: string) => del(`/api/family/shopping/${id}`, 'Could not remove the item.'),
    ideas,
  };
}
