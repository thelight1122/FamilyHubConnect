import { useCallback, useEffect, useState } from 'react';
import useAuth from '../context/useAuth';
import { apiRequest } from '../lib/apiClient';
import { failed, type LiveResult } from './liveResult';

export interface MemberAllowanceBalance {
  user_id: string;
  display_name: string;
  role: 'adult' | 'child';
  avatar_url?: string;
  balance_cents: number;
  total_earned_cents: number;
  total_spent_cents: number;
}

export interface AllowanceLedgerEntry {
  id: string;
  member_user_id: string;
  member_name: string;
  chore_id: string | null;
  entry_type: 'chore_credit' | 'parent_deposit' | 'payout' | 'adjustment';
  amount_cents: number;
  note: string;
  created_at: string;
}

export function formatMoney(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents) / 100;
  return `${sign}$${abs.toFixed(2)}`;
}

export default function useAllowance() {
  const { apiAuthEnabled, currentUser, csrfToken } = useAuth();
  const [balances, setBalances] = useState<MemberAllowanceBalance[]>([]);
  const [entries, setEntries] = useState<AllowanceLedgerEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAllowance = useCallback(async () => {
    if (!apiAuthEnabled || !currentUser?.id) return;
    setIsLoading(true);
    try {
      const { ok, data } = await apiRequest<{
        balances: MemberAllowanceBalance[];
        entries: AllowanceLedgerEntry[];
      }>('/api/family/allowance');
      if (!ok) {
        setError(data.message ?? 'Could not load allowance wallet.');
        return;
      }
      setBalances(data.balances ?? []);
      setEntries(data.entries ?? []);
      setError(null);
    } catch {
      setError('Could not load allowance wallet.');
    } finally {
      setIsLoading(false);
    }
  }, [apiAuthEnabled, currentUser?.id]);

  useEffect(() => {
    if (!apiAuthEnabled || !currentUser?.id) return;
    void loadAllowance();
  }, [apiAuthEnabled, currentUser?.id, loadAllowance]);

  const addEntry = useCallback(
    async (details: {
      memberUserId: string;
      entryType: 'parent_deposit' | 'payout' | 'chore_credit' | 'adjustment';
      amountDollars: string | number;
      note?: string;
    }): Promise<LiveResult> => {
      if (!apiAuthEnabled) return failed('Allowance wallet requires a live Family Hub account.');
      const dollars = Number(details.amountDollars);
      if (!Number.isFinite(dollars) || dollars <= 0) {
        return failed('Enter a dollar amount greater than $0.00.');
      }
      const amountCents = Math.round(dollars * 100);
      const { ok, data } = await apiRequest('/api/family/allowance/entry', {
        method: 'POST',
        body: {
          memberUserId: details.memberUserId,
          entryType: details.entryType,
          amountCents,
          note: details.note?.trim() ?? '',
        },
        csrfToken,
      });
      if (!ok) return failed(data.message ?? 'Could not save allowance entry.');
      await loadAllowance();
      return { ok: true };
    },
    [apiAuthEnabled, csrfToken, loadAllowance]
  );

  return {
    balances,
    entries,
    isLoading,
    error,
    reload: loadAllowance,
    addEntry,
  };
}
