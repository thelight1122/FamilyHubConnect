import { useState } from 'react';

// Family Announcements on Home. Children confirm each one (and cannot leave
// Home until they do); adults see who has confirmed and clear them.
export default function FamilyAnnouncements({ announcements, isAdult, onConfirm, onClear }) {
  const [busyId, setBusyId] = useState(null);
  const [message, setMessage] = useState('');
  if (!announcements.length) return null;

  const act = async (id, action) => {
    setBusyId(id);
    setMessage('');
    const outcome = await action(id);
    setBusyId(null);
    if (!outcome.ok) setMessage(outcome.message);
  };

  return (
    <section aria-label="Family announcements" className="space-y-3">
      {announcements.map((a) => {
        const waiting = !isAdult && !a.acked_by_me;
        const confirmed = (a.children ?? []).filter((c) => c.acked_at);
        return (
          <article
            key={a.id}
            className={`rounded-3xl border-2 p-5 shadow-sm ${waiting ? 'border-rose-300 bg-rose-50' : 'border-amber-200 bg-amber-50'}`}
          >
            <div className="flex items-center gap-2 text-amber-700">
              <span className="material-symbols-outlined">campaign</span>
              <p className="text-xs font-black uppercase tracking-widest">Family Announcement</p>
            </div>
            <p className="mt-3 whitespace-pre-wrap text-base font-bold text-slate-900">{a.body}</p>
            <p className="mt-2 text-xs font-semibold text-slate-500">
              From {a.author_name} · {new Date(a.created_at.replace(' ', 'T') + 'Z').toLocaleString()}
            </p>

            {waiting && (
              <>
                <p className="mt-3 text-sm font-semibold text-rose-700">Please read this and tap the button to keep using the app.</p>
                <button
                  type="button"
                  disabled={busyId === a.id}
                  onClick={() => act(a.id, onConfirm)}
                  className="mt-3 w-full rounded-2xl bg-primary px-4 py-3 text-sm font-black text-white shadow-lifted disabled:opacity-60"
                >
                  {busyId === a.id ? 'Confirming…' : 'I read it'}
                </button>
              </>
            )}
            {!isAdult && a.acked_by_me && (
              <p className="mt-3 text-xs font-bold text-emerald-700">✓ You confirmed this</p>
            )}

            {isAdult && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs font-semibold text-slate-600">
                  {a.children?.length
                    ? `Confirmed by ${confirmed.length} of ${a.children.length}: ${a.children.map((c) => `${c.display_name}${c.acked_at ? ' ✓' : ''}`).join(', ')}`
                    : 'No children with a login yet.'}
                </p>
                <button
                  type="button"
                  disabled={busyId === a.id}
                  onClick={() => act(a.id, onClear)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-black text-slate-700 disabled:opacity-60"
                >
                  Clear for everyone
                </button>
              </div>
            )}
          </article>
        );
      })}
      {message && <p className="text-sm font-semibold text-rose-600" role="alert">{message}</p>}
    </section>
  );
}
