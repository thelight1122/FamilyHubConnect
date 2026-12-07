import { useApiModule } from './useApiModule';

export type MaintenanceSection = 'vehicles' | 'home' | 'subscriptions';
export type MaintenanceStatus = 'Overdue' | 'Due soon' | 'Schedule' | 'Active' | 'Done';

export interface MaintenanceItem {
  id: string;
  section: string;
  title: string;
  detail: string | null;
  due_on: string | null;
  monthly_cost_cents: number | null;
  handled_at: string | null;
}

const DAY = 24 * 3600 * 1000;

// Status comes from the dates: past due, due within two weeks, or later.
export function maintenanceStatus(item: { due_on: string | null; handled_at: string | null; section: string }): MaintenanceStatus {
  if (item.handled_at) return 'Done';
  if (!item.due_on) return item.section === 'subscriptions' ? 'Active' : 'Schedule';
  const days = (new Date(`${item.due_on}T00:00:00`).getTime() - Date.now()) / DAY;
  if (days < 0) return 'Overdue';
  if (days <= 14) return 'Due soon';
  return 'Schedule';
}

export default function useMaintenance(familyId: string | undefined) {
  const api = useApiModule<{ items: MaintenanceItem[] }>('/api/family/maintenance', { items: [] }, Boolean(familyId));
  const items = api.data.items ?? [];
  const open = items.filter((i) => !i.handled_at);

  return {
    items,
    live: api.active,
    error: api.error,
    summary: {
      dueSoon: open.filter((i) => {
        const status = maintenanceStatus(i);
        return status === 'Overdue' || status === 'Due soon';
      }).length,
      openCount: open.length,
      monthlyCents: open.reduce((sum, i) => sum + (i.monthly_cost_cents ?? 0), 0),
    },
    addItem: (item: { section: MaintenanceSection; title: string; detail: string; dueOn: string; monthlyCost: string }) =>
      api.post('/api/family/maintenance', item),
    setHandled: (id: string, handled: boolean) => api.post(`/api/family/maintenance/${id}/toggle`, { handled }),
  };
}
