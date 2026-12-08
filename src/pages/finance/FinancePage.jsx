import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../config/paths';
import Avatar3D from '../../components/Avatar3D';
import Icon3D from '../../components/Icon3D';
import SectionArtwork from '../../components/SectionArtwork';
import Toast from '../../components/Toast';
import useToast from '../../hooks/useToast';
import useFamilyCore from '../../hooks/useFamilyCore';
import useAllowance, { formatMoney } from '../../hooks/useAllowance';
import useAuth from '../../context/useAuth';
import FamilyBankPage from './FamilyBankPage';

const entryLabels = {
  parent_deposit: { label: 'Allowance Loaded', icon: 'add_card', color: 'text-emerald-600', bg: 'bg-emerald-50' },
  chore_credit: { label: 'Chore Earned', icon: 'stars', color: 'text-amber-600', bg: 'bg-amber-50' },
  payout: { label: 'Spent / Paid Out', icon: 'shopping_bag', color: 'text-rose-600', bg: 'bg-rose-50' },
  adjustment: { label: 'Adjustment', icon: 'tune', color: 'text-slate-600', bg: 'bg-slate-100' },
  loan_disbursement: { label: 'Family Bank Loan', icon: 'account_balance', color: 'text-violet-600', bg: 'bg-violet-50' },
  loan_repayment: { label: 'Loan Repayment', icon: 'undo', color: 'text-violet-600', bg: 'bg-violet-50' },
};

export default function FinancePage() {
  const { apiAuthEnabled } = useAuth();
  // The allowance wallet runs on the PHP API; the Family Bank (ledger and loans) is a preview until it has an endpoint.
  return apiAuthEnabled ? <AllowanceWalletPage /> : <FamilyBankPage />;
}

function AllowanceWalletPage() {
  const { family, membership } = useFamilyCore();
  const { balances, entries, isLoading, error, reload, addEntry } = useAllowance();
  const [toast, showToast] = useToast();
  const isAdult = membership?.role === 'adult';

  const [memberUserId, setMemberUserId] = useState('');
  const [entryType, setEntryType] = useState('parent_deposit');
  const [amountDollars, setAmountDollars] = useState('10.00');
  const [note, setNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const effectiveMemberId = memberUserId || balances[0]?.user_id || '';

  const totalFamilyCents = useMemo(
    () => balances.reduce((sum, b) => sum + b.balance_cents, 0),
    [balances]
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!effectiveMemberId) {
      showToast('Select a family member first.');
      return;
    }
    setIsSaving(true);
    const res = await addEntry({
      memberUserId: effectiveMemberId,
      entryType,
      amountDollars,
      note,
    });
    setIsSaving(false);
    if (res.ok) {
      setNote('');
      showToast(entryType === 'payout' ? 'Payout recorded!' : 'Allowance loaded!');
    } else {
      showToast(res.message);
    }
  };

  return (
    <div className="px-4 sm:px-6 pt-6 pb-8 space-y-6">
      <Toast message={toast} />

      {/* 3D Pixar Finance Hero Card */}
      <section
        className="rounded-3xl bg-gradient-to-br from-violet-600 via-purple-600 to-indigo-600 p-5 sm:p-6 text-white pixar-card-3d animate-pixar-pop"
        style={{ background: 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 52%, #4f46e5 100%)' }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
          <div className="sm:col-span-7 space-y-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-extrabold uppercase tracking-wider">
              <span className="material-symbols-outlined text-sm filled-icon">credit_card</span>
              Allowance Wallet · Card Ready
            </span>
            <p className="text-3xl sm:text-4xl font-black tracking-tight pt-1">
              {formatMoney(totalFamilyCents)}
            </p>
            <p className="text-purple-100 text-xs font-bold">
              {family ? `${family.name} Family Allowance Pool` : 'Total family allowance balance'}
            </p>
            <div className="pt-1 flex items-center gap-3">
              <Icon3D name="wallet" sizeClass="size-11" animate />
              <button
                type="button"
                onClick={() => void reload()}
                className="rounded-2xl bg-white/20 hover:bg-white/30 px-4 py-2 text-xs font-extrabold transition-colors"
              >
                {isLoading ? 'Refreshing…' : 'Refresh Balances'}
              </button>
            </div>
          </div>
          <div className="sm:col-span-5">
            <SectionArtwork asset="finance-learning" eager className="animate-pixar-float" />
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700">
          {error}
        </div>
      )}

      <Link to={paths.financeBank} className="flex items-center justify-between rounded-2xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm font-bold text-violet-700">
        <span className="flex items-center gap-2"><span className="material-symbols-outlined">account_balance</span>Family Bank: loans and savings goals</span>
        <span className="material-symbols-outlined">chevron_right</span>
      </Link>

      {/* Per-Child Balance Cards */}
      <section>
        <h2 className="text-xs font-extrabold uppercase tracking-widest text-slate-400 mb-3 px-1">
          Child Allowance Balances
        </h2>
        {balances.length === 0 ? (
          <div className="playful-card p-5 text-center text-sm font-semibold text-slate-500">
            No children in the family yet. Invite a child from Family &amp; Invites to track their allowance!
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {balances.map((member) => (
              <div
                key={member.user_id}
                className="playful-card pixar-card-3d p-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar3D
                    avatarUrl={member.avatar_url}
                    seed={member.user_id}
                    name={member.display_name}
                    sizeClass="size-12"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-black text-slate-800 truncate">{member.display_name}</p>
                    <p className="text-[11px] font-bold text-slate-400 capitalize">{member.role}</p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-lg font-black text-emerald-600">{formatMoney(member.balance_cents)}</p>
                  <p className="text-[11px] font-semibold text-slate-400">
                    Earned {formatMoney(member.total_earned_cents)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Adult Load / Payout Form */}
      {isAdult && balances.length > 0 && (
        <section className="playful-card p-5">
          <h2 className="text-base font-black text-slate-800 mb-3">Load Allowance or Record Payout</h2>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">Family Member</label>
                <select
                  value={effectiveMemberId}
                  onChange={(e) => setMemberUserId(e.target.value)}
                  className="w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2.5 text-sm font-bold text-slate-800 outline-none focus:border-primary"
                >
                  {balances.map((b) => (
                    <option key={b.user_id} value={b.user_id}>
                      {b.display_name} ({formatMoney(b.balance_cents)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">Action</label>
                <select
                  value={entryType}
                  onChange={(e) => setEntryType(e.target.value)}
                  className="w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2.5 text-sm font-bold text-slate-800 outline-none focus:border-primary"
                >
                  <option value="parent_deposit">Load Allowance (+)</option>
                  <option value="chore_credit">Credit Chore Bonus (+)</option>
                  <option value="payout">Record Spend / Payout (-)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">Amount ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amountDollars}
                  onChange={(e) => setAmountDollars(e.target.value)}
                  className="w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2.5 text-sm font-bold text-slate-800 outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">Note</label>
                <input
                  type="text"
                  maxLength={200}
                  placeholder="e.g. Weekly chores, mowing lawn"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="w-full rounded-2xl bg-primary hover:bg-primary-dark text-white font-black py-3.5 text-sm shadow-sm disabled:opacity-60 transition-colors"
            >
              {isSaving ? 'Saving…' : entryType === 'payout' ? 'Record Payout' : 'Load Allowance'}
            </button>
          </form>
        </section>
      )}

      {/* Ledger History */}
      <section className="playful-card p-5">
        <h2 className="text-base font-black text-slate-800 mb-3">Recent Activity</h2>
        {entries.length === 0 ? (
          <p className="text-xs font-semibold text-slate-400">No allowance transactions yet.</p>
        ) : (
          <div className="space-y-2.5">
            {entries.map((entry) => {
              const meta = entryLabels[entry.entry_type] ?? entryLabels.adjustment;
              const positive = entry.amount_cents >= 0;
              return (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`size-10 rounded-xl ${meta.bg} ${meta.color} flex items-center justify-center shrink-0`}>
                      <span className="material-symbols-outlined text-xl filled-icon">{meta.icon}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-800 truncate">
                        {entry.member_name} · {entry.note || meta.label}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-400">{meta.label}</p>
                    </div>
                  </div>
                  <span className={`text-sm font-black shrink-0 ${positive ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {positive ? '+' : ''}{formatMoney(entry.amount_cents)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
