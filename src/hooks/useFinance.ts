import useAuth from '../context/useAuth';
import { useApiModule } from './useApiModule';
import { failed, type LiveResult } from './liveResult';

type Entry = { id: string; member_id: string; amount_cents: number; kind: string; note: string | null; created_at: string };
type Balance = { member_id: string | null; balance_cents: number | null };
type Goal = { id: string; member_id: string; title: string; target_cents: number };
type Loan = { id: string; borrower_id: string; amount_cents: number; repaid_cents?: number; purpose: string; status: string; created_at: string };

// What is still owed on a loan.
export const owedCents = (loan: Loan) => Math.max(0, loan.amount_cents - (loan.repaid_cents ?? 0));
type BankData = { entries: Entry[]; balances: Balance[]; goals: Goal[]; loans: Loan[] };

export const toCents = (dollars: string | number) => Math.round(Number(dollars) * 100);
export const formatCents = (cents: number | null | undefined) => `$${(Number(cents || 0) / 100).toFixed(2)}`;

const empty: BankData = { entries: [], balances: [], goals: [], loans: [] };

// Balances come from the allowance ledger, so the Bank and Allowance pages
// agree. The API returns only what this person may see: a child gets their
// own money, an adult the whole family's.
export default function useFinance(familyId: string | undefined) {
  const { currentUser } = useAuth();
  const userId = currentUser?.id ?? null;
  const api = useApiModule<BankData>('/api/family/bank', empty, Boolean(familyId && userId));
  const entries = api.data.entries ?? [];
  const balances = api.data.balances ?? [];
  const goals = api.data.goals ?? [];
  const loans = api.data.loans ?? [];

  const requestLoan = async ({ amount, purpose }: { amount: string | number; purpose: string }): Promise<LiveResult> => {
    const amountCents = toCents(amount);
    if (!Number.isFinite(amountCents) || amountCents <= 0) return failed('Enter an amount above $0.');
    if (!purpose.trim()) return failed('Describe what the money is for.');
    return api.post('/api/family/bank/loans', { amountCents, purpose: purpose.trim() });
  };

  return {
    entries,
    balances,
    goals,
    loans,
    live: api.active,
    error: api.error,
    myBalanceCents: Number(balances.find((b) => b.member_id === userId)?.balance_cents ?? 0),
    familyTotalCents: balances.reduce((sum, b) => sum + Number(b.balance_cents ?? 0), 0),
    myEntries: entries.filter((e) => e.member_id === userId),
    myGoal: goals.find((g) => g.member_id === userId) ?? null,
    pendingLoans: loans.filter((l) => l.status === 'pending'),
    approvedLoans: loans.filter((l) => l.status === 'approved'),
    requestLoan,
    decideLoan: (id: string, approve: boolean) => api.post(`/api/family/bank/loans/${id}/decide`, { approve }),
    withdrawLoan: (id: string) => api.post(`/api/family/bank/loans/${id}/withdraw`, {}),
    // Paid from the borrower's wallet; the borrower or a family adult records it.
    repayLoan: (id: string, dollars: string | number): Promise<LiveResult> => {
      const amountCents = toCents(dollars);
      if (!Number.isFinite(amountCents) || amountCents <= 0) return Promise.resolve(failed('Enter an amount above $0.'));
      return api.post(`/api/family/bank/loans/${id}/repay`, { amountCents });
    },
    setGoal: (title: string, target: string | number) =>
      api.post('/api/family/bank/goal', { title: title.trim(), targetCents: toCents(target) }),
    userId,
  };
}
