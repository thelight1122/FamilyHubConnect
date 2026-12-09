import { useMemo, useState } from 'react';
import Icon3D from '../../components/Icon3D';
import Toast from '../../components/Toast';
import useAuth from '../../context/useAuth';
import useCalendar from '../../hooks/useCalendar';
import useFamilyCore from '../../hooks/useFamilyCore';
import useToast from '../../hooks/useToast';

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// The 6-week grid (42 days, Sunday first) that shows a month.
function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - first.getDay());
  return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

function timeLabel(e) {
  if (e.all_day) return 'All day';
  const fmt = (s) => new Date(`${s}:00`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return e.ends_at ? `${fmt(e.starts_at)} – ${fmt(e.ends_at)}` : fmt(e.starts_at);
}

const blankForm = (day) => ({
  id: null, title: '', allDay: false, date: day, start: '09:00', end: '', location: '', notes: '',
  repeat: 'none', repeatUntil: '', memberIds: [],
});

export default function CalendarPage() {
  const { role } = useAuth();
  const { family, members } = useFamilyCore();
  const [toast, showToast] = useToast();
  const today = ymd(new Date());
  const [cursor, setCursor] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [selected, setSelected] = useState(today);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const days = useMemo(() => monthGrid(cursor.y, cursor.m), [cursor]);
  const calendar = useCalendar(ymd(days[0]), ymd(days[41]), Boolean(family?.id));
  const byDay = useMemo(() => {
    const map = {};
    for (const e of calendar.events) (map[e.starts_at.slice(0, 10)] ??= []).push(e);
    return map;
  }, [calendar.events]);
  const nameOf = (id) => members.find((m) => m.user_id === id)?.display_name ?? 'Family member';

  const shiftMonth = (delta) => setCursor(({ y, m }) => { const d = new Date(y, m + delta, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const goToday = () => { const d = new Date(); setCursor({ y: d.getFullYear(), m: d.getMonth() }); setSelected(today); };

  const openEdit = (e) => {
    const start = e.series_starts_at ?? e.starts_at;
    const end = e.series_ends_at ?? e.ends_at;
    setForm({
      id: e.id, title: e.title, allDay: e.all_day, date: start.slice(0, 10), start: start.slice(11, 16) || '09:00',
      end: end && !e.all_day ? end.slice(11, 16) : '', location: e.location, notes: e.notes,
      repeat: e.repeat, repeatUntil: e.repeat_until ?? '', memberIds: e.member_ids,
    });
  };

  const save = async (ev) => {
    ev.preventDefault();
    const input = {
      title: form.title,
      allDay: form.allDay,
      startsAt: form.allDay ? form.date : `${form.date}T${form.start}`,
      endsAt: !form.allDay && form.end ? `${form.date}T${form.end}` : null,
      location: form.location,
      notes: form.notes,
      repeat: form.repeat,
      repeatUntil: form.repeat !== 'none' && form.repeatUntil ? form.repeatUntil : null,
      memberIds: form.memberIds,
    };
    setSaving(true);
    const outcome = form.id ? await calendar.update(form.id, input) : await calendar.add(input);
    setSaving(false);
    if (!outcome.ok) { showToast(outcome.message); return; }
    showToast(form.id ? 'Event updated' : 'Event added');
    setSelected(form.date);
    setForm(null);
  };

  const remove = async () => {
    const what = form.repeat !== 'none' ? 'every repeat of this event' : 'this event';
    if (!window.confirm(`Remove ${what}?`)) return;
    const outcome = await calendar.remove(form.id);
    showToast(outcome.ok ? 'Event removed' : outcome.message);
    if (outcome.ok) setForm(null);
  };

  const toggleMember = (id) => setForm((f) => ({
    ...f, memberIds: f.memberIds.includes(id) ? f.memberIds.filter((x) => x !== id) : [...f.memberIds, id],
  }));

  const dayEvents = byDay[selected] ?? [];
  const monthName = new Date(cursor.y, cursor.m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  return (
    <div className="px-4 sm:px-6 pt-6 pb-8 space-y-5">
      <Toast message={toast} />
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Icon3D name="calendar" fallbackIcon="calendar_month" sizeClass="size-12" />
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">Family Calendar</h1>
            <p className="text-xs font-bold text-slate-400">Everyone's plans in one place</p>
          </div>
        </div>
        <button type="button" onClick={() => setForm(blankForm(selected))} className="rounded-2xl bg-primary px-4 py-3 text-sm font-black text-white shadow-lifted">
          + Add
        </button>
      </div>

      {calendar.error && <p className="text-sm font-semibold text-rose-600" role="alert">{calendar.error}</p>}

      <section className="playful-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <button type="button" onClick={() => shiftMonth(-1)} aria-label="Previous month" className="rounded-xl p-2 hover:bg-slate-100">
            <span className="material-symbols-outlined">chevron_left</span>
          </button>
          <div className="text-center">
            <p className="text-lg font-black text-slate-900">{monthName}</p>
            <button type="button" onClick={goToday} className="text-xs font-bold text-primary">Today</button>
          </div>
          <button type="button" onClick={() => shiftMonth(1)} aria-label="Next month" className="rounded-xl p-2 hover:bg-slate-100">
            <span className="material-symbols-outlined">chevron_right</span>
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-black uppercase text-slate-400">
          {WEEKDAYS.map((d) => <div key={d}>{d}</div>)}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {days.map((d) => {
            const key = ymd(d);
            const inMonth = d.getMonth() === cursor.m;
            const count = byDay[key]?.length ?? 0;
            const isSel = key === selected;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelected(key)}
                aria-label={`${d.toDateString()}${count ? `, ${count} event${count > 1 ? 's' : ''}` : ''}`}
                aria-pressed={isSel}
                className={`flex h-12 flex-col items-center justify-center rounded-xl text-sm font-bold transition-colors ${
                  isSel ? 'bg-primary text-white' : key === today ? 'bg-primary/10 text-primary' : inMonth ? 'text-slate-800 hover:bg-slate-100' : 'text-slate-300 hover:bg-slate-50'
                }`}
              >
                {d.getDate()}
                {count > 0 && <span className={`mt-0.5 size-1.5 rounded-full ${isSel ? 'bg-white' : 'bg-rose-500'}`} />}
              </button>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="px-1 text-sm font-black uppercase tracking-widest text-slate-500">
          {new Date(`${selected}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
        </h2>
        {dayEvents.length === 0 && <p className="playful-card p-4 text-sm font-semibold text-slate-500">Nothing planned. Tap + Add to plan something.</p>}
        {dayEvents.map((e) => (
          <button
            key={`${e.id}-${e.starts_at}`}
            type="button"
            disabled={!e.can_edit}
            onClick={() => openEdit(e)}
            className="playful-card w-full p-4 text-left disabled:cursor-default"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-black text-slate-900">{e.title}</p>
                <p className="text-xs font-semibold text-slate-500">
                  {timeLabel(e)}{e.location ? ` · ${e.location}` : ''}
                  {e.repeat !== 'none' ? ` · repeats ${e.repeat}` : ''}
                </p>
                <p className="mt-1 text-xs font-semibold text-slate-400">
                  {e.source === 'sports' ? 'From Sports Locker' : e.member_ids.length ? `For ${e.member_ids.map(nameOf).join(', ')}` : 'For everyone'}
                </p>
                {e.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{e.notes}</p>}
              </div>
              {e.can_edit && <span className="material-symbols-outlined text-slate-400">edit</span>}
            </div>
          </button>
        ))}
      </section>

      {form && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/40 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label={form.id ? 'Edit event' : 'Add event'}>
          <form onSubmit={save} className="max-h-[90dvh] w-full max-w-md space-y-3 overflow-y-auto rounded-3xl bg-white p-5 shadow-lifted">
            <h2 className="text-lg font-black text-slate-900">{form.id ? 'Edit event' : 'Add event'}</h2>
            <label className="block text-xs font-bold text-slate-500">Title
              <input required maxLength={160} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-sm text-slate-900" />
            </label>
            <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
              <input type="checkbox" checked={form.allDay} onChange={(e) => setForm({ ...form, allDay: e.target.checked })} /> All day
            </label>
            <div className="grid grid-cols-3 gap-2">
              <label className={`block text-xs font-bold text-slate-500 ${form.allDay ? 'col-span-3' : ''}`}>Date
                <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 p-2 text-sm text-slate-900" />
              </label>
              {!form.allDay && (
                <>
                  <label className="block text-xs font-bold text-slate-500">Starts
                    <input type="time" required value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 p-2 text-sm text-slate-900" />
                  </label>
                  <label className="block text-xs font-bold text-slate-500">Ends
                    <input type="time" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 p-2 text-sm text-slate-900" />
                  </label>
                </>
              )}
            </div>
            <label className="block text-xs font-bold text-slate-500">Where
              <input maxLength={160} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-sm text-slate-900" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-bold text-slate-500">Repeats
                <select value={form.repeat} onChange={(e) => setForm({ ...form, repeat: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 p-2 text-sm text-slate-900">
                  <option value="none">Doesn't repeat</option>
                  <option value="weekly">Every week</option>
                  <option value="monthly">Every month</option>
                </select>
              </label>
              {form.repeat !== 'none' && (
                <label className="block text-xs font-bold text-slate-500">Until (optional)
                  <input type="date" value={form.repeatUntil} onChange={(e) => setForm({ ...form, repeatUntil: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 p-2 text-sm text-slate-900" />
                </label>
              )}
            </div>
            <fieldset className="space-y-1">
              <legend className="text-xs font-bold text-slate-500">Who is it for? (none ticked = everyone)</legend>
              <div className="flex flex-wrap gap-2">
                {members.map((m) => (
                  <label key={m.user_id} className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-bold ${form.memberIds.includes(m.user_id) ? 'border-primary bg-primary/10 text-primary' : 'border-slate-200 text-slate-600'}`}>
                    <input type="checkbox" className="sr-only" checked={form.memberIds.includes(m.user_id)} onChange={() => toggleMember(m.user_id)} />
                    {m.display_name}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block text-xs font-bold text-slate-500">Notes
              <textarea maxLength={2000} rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-sm text-slate-900" />
            </label>
            {form.id && form.repeat !== 'none' && <p className="text-xs font-semibold text-amber-700">Changes apply to every repeat of this event.</p>}
            <div className="flex items-center justify-between gap-2 pt-1">
              {form.id ? (
                <button type="button" onClick={remove} className="rounded-xl px-3 py-2 text-sm font-bold text-rose-600 hover:bg-rose-50">Remove</button>
              ) : <span />}
              <div className="flex gap-2">
                <button type="button" onClick={() => setForm(null)} className="rounded-xl px-3 py-2 text-sm font-bold text-slate-600">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-xl bg-primary px-4 py-2 text-sm font-black text-white disabled:opacity-60">{saving ? 'Saving…' : 'Save'}</button>
              </div>
            </div>
            {role !== 'adult' && <p className="text-[11px] font-semibold text-slate-400">Adults can see and change every event.</p>}
          </form>
        </div>
      )}
    </div>
  );
}
