import useAuth from '../context/useAuth';
import { notAvailable } from './liveResult';

type Entry = { id: string; member_id: string; amount_cents: number; kind: string; note: string | null; created_at: string };
type Balance = { member_id: string | null; balance_cents: number | null };
type Goal = { id: string; member_id: string; title: string; target_cents: number };
type Loan = { id: string; borrower_id: string; amount_cents: number; purpose: string; status: string; created_at: string };

export const toCents = (dollars: string | number) => Math.round(Number(dollars) * 100);
export const formatCents = (cents: number | null | undefined) => `$${(Number(cents || 0) / 100).toFixed(2)}`;

// The PHP API has no bank or loan endpoint yet, so these pages run as a
// prototype. (Allowance has its own hook and endpoint.)
export default function useFinance(familyId: string | undefined) {
  void familyId;
  const { currentUser } = useAuth();
  const userId = currentUser?.id ?? null;
  return {
    entries: [] as Entry[],
    balances: [] as Balance[],
    goals: [] as Goal[],
    loans: [] as Loan[],
    live: false,
    error: null as string | null,
    myBalanceCents: 0,
    familyTotalCents: 0,
    myEntries: [] as Entry[],
    myGoal: null as Goal | null,
    pendingLoans: [] as Loan[],
    approvedLoans: [] as Loan[],
    requestLoan: notAvailable,
    decideLoan: notAvailable,
    userId,
  };
}
