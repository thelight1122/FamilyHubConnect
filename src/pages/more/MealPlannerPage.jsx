import { useMemo, useState } from 'react';
import BackHeader from '../../components/BackHeader';
import Toast from '../../components/Toast';
import { paths } from '../../config/paths';
import useAuth from '../../context/useAuth';
import useFamilyCore from '../../hooks/useFamilyCore';
import useMeals from '../../hooks/useMeals';
import useToast from '../../hooks/useToast';

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
const TABS = [['plan', 'Meal Plan'], ['shopping', 'Shopping List'], ['ideas', 'Meal Ideas']];
const lines = (text) => text.split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean);

export default function MealPlannerPage() {
  const { role, currentUser } = useAuth();
  const isAdult = role === 'adult';
  const { family } = useFamilyCore();
  const [toast, showToast] = useToast();
  const [tab, setTab] = useState('plan');
  const today = ymd(new Date());
  const meals = useMeals(today, Boolean(family?.id));

  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() + i); return ymd(d);
  }), []);
  const byDay = useMemo(() => {
    const map = {};
    for (const m of meals.meals) (map[m.plan_date] ??= []).push(m);
    return map;
  }, [meals.meals]);

  const blankMeal = { date: today, slot: 'dinner', title: '', ingredients: '', notes: '' };
  const [mealForm, setMealForm] = useState(null);
  const [item, setItem] = useState({ name: '', quantity: '' });
  const [ideaMode, setIdeaMode] = useState('pantry');
  const [onHand, setOnHand] = useState('');
  const [wishes, setWishes] = useState('');
  const [idea, setIdea] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn, okMsg) => {
    setBusy(true);
    const outcome = await fn();
    setBusy(false);
    if (!outcome.ok) showToast(outcome.message);
    else if (okMsg) showToast(okMsg);
    return outcome.ok;
  };

  const saveMeal = async (e) => {
    e.preventDefault();
    if (await run(() => meals.addMeal(mealForm), 'Meal added to the plan')) setMealForm(null);
  };

  const addItem = async (e) => {
    e.preventDefault();
    if (!item.name.trim()) return;
    if (await run(() => meals.addItems([item.name.trim()], item.quantity.trim()), isAdult ? 'Added to the list' : 'Request sent to your adults')) {
      setItem({ name: '', quantity: '' });
    }
  };

  const getIdeas = async (e) => {
    e.preventDefault();
    setBusy(true);
    setIdea('');
    const outcome = await meals.ideas({ mode: ideaMode, ingredients: onHand, notes: wishes });
    setBusy(false);
    if (outcome.ok) setIdea(outcome.text); else showToast(outcome.message);
  };

  const requested = meals.shopping.filter((i) => i.status === 'requested');
  const needed = meals.shopping.filter((i) => i.status === 'needed');
  const bought = meals.shopping.filter((i) => i.status === 'bought');

  const itemRow = (i) => (
    <li key={i.id} className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white p-3">
      {i.status !== 'requested' && (
        <input
          type="checkbox"
          aria-label={`${i.name} bought`}
          checked={i.status === 'bought'}
          onChange={() => run(() => meals.setBought(i.id, i.status !== 'bought'))}
          className="size-5 accent-emerald-600"
        />
      )}
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-bold ${i.status === 'bought' ? 'text-slate-400 line-through' : 'text-slate-800'}`}>
          {i.name}{i.quantity ? <span className="font-semibold text-slate-500"> · {i.quantity}</span> : null}
        </p>
        {i.status === 'requested' && <p className="text-xs font-semibold text-amber-700">Requested by {i.added_by_name ?? 'a child'}</p>}
      </div>
      {i.status === 'requested' && isAdult && (
        <button type="button" onClick={() => run(() => meals.approve(i.id), 'Added to the list')} className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-black text-emerald-700">Approve</button>
      )}
      {(isAdult || (i.status === 'requested' && i.added_by_user_id === currentUser?.id)) && (
        <button type="button" onClick={() => run(() => meals.removeItem(i.id))} aria-label={`Remove ${i.name}`} className="rounded-lg px-2 py-1 text-slate-400 hover:text-rose-600">
          <span className="material-symbols-outlined text-lg">close</span>
        </button>
      )}
    </li>
  );

  return (
    <div className="min-h-screen bg-[#fffbf5] pb-24">
      <Toast message={toast} />
      <BackHeader title="Meal Planner" backTo={paths.more} />
      <main className="mx-auto max-w-2xl space-y-4 p-4">
        <nav className="flex gap-2 rounded-2xl bg-white p-1.5 shadow-sm" aria-label="Meal Planner sections">
          {TABS.map(([key, label]) => (
            <button key={key} type="button" onClick={() => setTab(key)} aria-pressed={tab === key}
              className={`flex-1 rounded-xl py-2.5 text-sm font-black ${tab === key ? 'bg-primary text-white' : 'text-slate-500'}`}>
              {label}{key === 'shopping' && requested.length > 0 && isAdult ? ` (${requested.length})` : ''}
            </button>
          ))}
        </nav>
        {meals.error && <p className="text-sm font-semibold text-rose-600" role="alert">{meals.error}</p>}

        {tab === 'plan' && (
          <section className="space-y-3">
            {isAdult && (
              <button type="button" onClick={() => setMealForm(blankMeal)} className="w-full rounded-2xl bg-primary py-3 text-sm font-black text-white shadow-lifted">+ Plan a meal</button>
            )}
            {days.map((day) => (
              <div key={day} className="playful-card p-4">
                <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                  {day === today ? 'Today' : new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}
                </p>
                {(byDay[day] ?? []).length === 0 ? (
                  <p className="mt-1 text-sm font-semibold text-slate-400">Nothing planned</p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {byDay[day].map((m) => (
                      <li key={m.id} className="flex items-start gap-3">
                        <span className="mt-0.5 w-20 shrink-0 text-xs font-black capitalize text-primary">{m.slot}</span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-slate-900">{m.title}</p>
                          {m.ingredients && <p className="text-xs text-slate-500">{lines(m.ingredients).join(', ')}</p>}
                          {m.notes && <p className="text-xs italic text-slate-500">{m.notes}</p>}
                        </div>
                        {isAdult && m.ingredients && (
                          <button type="button" onClick={() => run(() => meals.addItems(lines(m.ingredients)), 'Ingredients added to the list')} className="rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-black text-emerald-700">To list</button>
                        )}
                        {isAdult && (
                          <button type="button" aria-label={`Remove ${m.title}`} onClick={() => window.confirm(`Remove ${m.title}?`) && run(() => meals.removeMeal(m.id))} className="text-slate-400 hover:text-rose-600">
                            <span className="material-symbols-outlined text-lg">close</span>
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </section>
        )}

        {tab === 'shopping' && (
          <section className="space-y-4">
            <form onSubmit={addItem} className="playful-card flex flex-wrap gap-2 p-4">
              <input value={item.name} onChange={(e) => setItem({ ...item, name: e.target.value })} maxLength={160}
                placeholder={isAdult ? 'Add an item' : 'Ask for something (shampoo, snacks…)'} aria-label="Item"
                className="min-w-0 flex-[3] rounded-xl border border-slate-200 p-2.5 text-sm" />
              <input value={item.quantity} onChange={(e) => setItem({ ...item, quantity: e.target.value })} maxLength={60}
                placeholder="How many" aria-label="Quantity" className="min-w-0 flex-1 rounded-xl border border-slate-200 p-2.5 text-sm" />
              <button type="submit" disabled={busy} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-black text-white disabled:opacity-60">{isAdult ? 'Add' : 'Request'}</button>
            </form>
            {requested.length > 0 && (
              <div className="space-y-2">
                <h2 className="px-1 text-xs font-black uppercase tracking-widest text-amber-700">{isAdult ? 'Waiting for your OK' : 'Waiting for an adult'}</h2>
                <ul className="space-y-2">{requested.map(itemRow)}</ul>
              </div>
            )}
            <div className="space-y-2">
              <h2 className="px-1 text-xs font-black uppercase tracking-widest text-slate-500">To buy ({needed.length})</h2>
              {needed.length === 0 ? <p className="px-1 text-sm font-semibold text-slate-400">The list is empty.</p> : <ul className="space-y-2">{needed.map(itemRow)}</ul>}
            </div>
            {bought.length > 0 && (
              <div className="space-y-2">
                <h2 className="px-1 text-xs font-black uppercase tracking-widest text-slate-400">Bought this week</h2>
                <ul className="space-y-2">{bought.map(itemRow)}</ul>
              </div>
            )}
          </section>
        )}

        {tab === 'ideas' && (
          <section className="space-y-3">
            {!meals.aiConnected ? (
              <div className="playful-card p-5 text-center">
                <span className="material-symbols-outlined text-4xl text-slate-300">smart_toy</span>
                <p className="mt-2 text-sm font-black text-slate-700">Meal ideas aren't connected yet</p>
                <p className="mt-1 text-xs font-semibold text-slate-500">Once your family's AI is set up, ask for a week of dinners or a meal from what's in the kitchen.</p>
              </div>
            ) : (
              <form onSubmit={getIdeas} className="playful-card space-y-3 p-4">
                <div className="flex gap-2" role="radiogroup" aria-label="What kind of ideas">
                  {[['pantry', 'Use what we have'], ['week', 'Plan the week']].map(([key, label]) => (
                    <button key={key} type="button" role="radio" aria-checked={ideaMode === key} onClick={() => setIdeaMode(key)}
                      className={`flex-1 rounded-xl border-2 py-2 text-sm font-black ${ideaMode === key ? 'border-primary bg-primary/10 text-primary' : 'border-slate-200 text-slate-500'}`}>{label}</button>
                  ))}
                </div>
                {ideaMode === 'pantry' && (
                  <label className="block text-xs font-bold text-slate-500">What's in the kitchen?
                    <textarea required rows={3} maxLength={1000} value={onHand} onChange={(e) => setOnHand(e.target.value)} placeholder="rice, eggs, frozen peas, cheese…" className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-sm text-slate-900" />
                  </label>
                )}
                <label className="block text-xs font-bold text-slate-500">Anything to keep in mind? (optional)
                  <input maxLength={500} value={wishes} onChange={(e) => setWishes(e.target.value)} placeholder="vegetarian Monday, no nuts, under 30 minutes" className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-sm text-slate-900" />
                </label>
                <button type="submit" disabled={busy} className="w-full rounded-xl bg-primary py-3 text-sm font-black text-white disabled:opacity-60">{busy ? 'Thinking…' : 'Get ideas'}</button>
              </form>
            )}
            {idea && (
              <div className="playful-card p-4">
                <p className="whitespace-pre-wrap text-sm text-slate-800">{idea}</p>
                <p className="mt-3 text-[11px] font-semibold text-slate-400">Ideas from a small AI model. Check labels for allergies.</p>
              </div>
            )}
          </section>
        )}
      </main>

      {mealForm && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/40 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Plan a meal">
          <form onSubmit={saveMeal} className="w-full max-w-md space-y-3 rounded-3xl bg-white p-5 shadow-lifted">
            <h2 className="text-lg font-black text-slate-900">Plan a meal</h2>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-bold text-slate-500">Day
                <input type="date" required value={mealForm.date} onChange={(e) => setMealForm({ ...mealForm, date: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 p-2 text-sm text-slate-900" />
              </label>
              <label className="block text-xs font-bold text-slate-500">Meal
                <select value={mealForm.slot} onChange={(e) => setMealForm({ ...mealForm, slot: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 p-2 text-sm capitalize text-slate-900">
                  {SLOTS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            </div>
            <label className="block text-xs font-bold text-slate-500">What's cooking?
              <input required maxLength={160} value={mealForm.title} onChange={(e) => setMealForm({ ...mealForm, title: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-sm text-slate-900" />
            </label>
            <label className="block text-xs font-bold text-slate-500">Ingredients (one per line, optional)
              <textarea rows={3} maxLength={4000} value={mealForm.ingredients} onChange={(e) => setMealForm({ ...mealForm, ingredients: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-sm text-slate-900" />
            </label>
            <label className="block text-xs font-bold text-slate-500">Notes
              <input maxLength={2000} value={mealForm.notes} onChange={(e) => setMealForm({ ...mealForm, notes: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-sm text-slate-900" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setMealForm(null)} className="rounded-xl px-3 py-2 text-sm font-bold text-slate-600">Cancel</button>
              <button type="submit" disabled={busy} className="rounded-xl bg-primary px-4 py-2 text-sm font-black text-white disabled:opacity-60">Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
