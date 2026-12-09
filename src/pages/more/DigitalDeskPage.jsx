import { useEffect, useRef, useState } from 'react';
import BackHeader from '../../components/BackHeader';
import Toast from '../../components/Toast';
import { paths } from '../../config/paths';
import useAuth from '../../context/useAuth';
import useFamilyCore from '../../hooks/useFamilyCore';
import useDesk, { DESK_SUBJECTS } from '../../hooks/useDesk';
import useToast from '../../hooks/useToast';

const TABS = [['tutor', 'AI Tutor'], ['work', 'Assignments'], ['progress', 'Progress']];
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function dueLabel(due, today) {
  if (!due) return null;
  if (due < today) return { text: 'Overdue', cls: 'text-rose-600' };
  if (due === today) return { text: 'Due today', cls: 'text-amber-600' };
  return {
    text: `Due ${new Date(`${due}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`,
    cls: 'text-slate-500',
  };
}

export default function DigitalDeskPage() {
  const { role } = useAuth();
  const isAdult = role === 'adult';
  const { family } = useFamilyCore();
  const [toast, showToast] = useToast();
  const [tab, setTab] = useState('tutor');
  const [childId, setChildId] = useState(null);
  const desk = useDesk(childId, Boolean(family?.id));
  const today = ymd(new Date());
  const [busy, setBusy] = useState(false);

  const [subject, setSubject] = useState('Math');
  const [question, setQuestion] = useState('');
  const [work, setWork] = useState({ title: '', subject: 'Math', dueDate: '', notes: '' });
  const [profile, setProfile] = useState(null);
  const chatEnd = useRef(null);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ block: 'end' });
  }, [desk.messages.length, tab]);

  const run = async (fn, okMsg) => {
    setBusy(true);
    const outcome = await fn();
    setBusy(false);
    if (!outcome.ok) showToast(outcome.message);
    else if (okMsg) showToast(okMsg);
    return outcome.ok;
  };

  const send = async (e) => {
    e.preventDefault();
    const text = question.trim();
    if (!text) return;
    if (await run(() => desk.ask(subject, text))) setQuestion('');
  };

  const addWork = async (e) => {
    e.preventDefault();
    if (!work.title.trim()) return;
    if (await run(() => desk.addAssignment(work), 'Added to the desk')) setWork({ title: '', subject: work.subject, dueDate: '', notes: '' });
  };

  const editProfile = () =>
    setProfile({
      grade: desk.profile?.grade ?? '',
      learningStyle: desk.profile?.learning_style ?? '',
      focus: desk.profile?.focus ?? '',
    });

  const saveProfile = async (e) => {
    e.preventDefault();
    if (await run(() => desk.saveProfile(profile), 'Learning profile saved')) setProfile(null);
  };

  const todo = desk.assignments.filter((a) => a.status === 'todo');
  const done = desk.assignments.filter((a) => a.status === 'done');
  const name = desk.child?.name;

  return (
    <div className="min-h-screen bg-[#fffbf5] pb-24">
      <Toast message={toast} />
      <BackHeader title="Digital Desk" backTo={paths.more} />
      <main className="mx-auto max-w-2xl space-y-4 p-4">
        {isAdult && desk.children.length > 1 && (
          <div className="flex gap-2 overflow-x-auto" aria-label="Whose desk">
            {desk.children.map((c) => (
              <button
                key={c.user_id}
                type="button"
                onClick={() => setChildId(c.user_id)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-bold ${
                  c.user_id === desk.child?.id ? 'border-primary bg-primary text-white' : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {c.display_name}
              </button>
            ))}
          </div>
        )}

        {isAdult && desk.children.length === 0 && (
          <div className="playful-card p-5 text-center">
            <p className="text-sm font-black text-slate-700">Add a child to your family to set up their desk.</p>
          </div>
        )}

        {desk.child && (
          <>
            <nav className="flex gap-2 rounded-2xl bg-white p-1.5 shadow-sm" aria-label="Digital Desk sections">
              {TABS.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  aria-pressed={tab === key}
                  className={`flex-1 rounded-xl py-2.5 text-sm font-black ${tab === key ? 'bg-primary text-white' : 'text-slate-500'}`}
                >
                  {label}
                  {key === 'work' && todo.length > 0 ? ` (${todo.length})` : ''}
                </button>
              ))}
            </nav>
            {desk.error && <p className="text-sm font-semibold text-rose-600" role="alert">{desk.error}</p>}

            {tab === 'tutor' && (
              <section className="space-y-3">
                {!desk.aiConnected ? (
                  <div className="playful-card p-5 text-center">
                    <span className="material-symbols-outlined text-3xl text-slate-300">school</span>
                    <p className="mt-2 text-sm font-black text-slate-700">The AI Tutor isn't connected yet</p>
                  </div>
                ) : (
                  <>
                    <p className="rounded-xl bg-sky-50 p-3 text-xs font-semibold text-sky-800">
                      {isAdult
                        ? `${name}'s tutor gives hints and asks questions so they learn to solve it. You can read their conversations here.`
                        : 'Your tutor helps you work it out with hints and questions. Your adults can see these chats.'}
                    </p>
                    <div className="playful-card max-h-[55vh] space-y-3 overflow-y-auto p-4">
                      {desk.messages.length === 0 && (
                        <p className="text-center text-sm font-semibold text-slate-400">
                          Ask about homework, or something you want to understand.
                        </p>
                      )}
                      {desk.messages.map((msg) => (
                        <div key={msg.id} className={`flex ${msg.sender === 'child' ? 'justify-end' : 'justify-start'}`}>
                          <div
                            className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${
                              msg.sender === 'child' ? 'bg-primary text-white' : 'bg-slate-100 text-slate-800'
                            }`}
                          >
                            {msg.subject && msg.sender === 'child' && (
                              <p className="text-[10px] font-black uppercase tracking-wider opacity-75">{msg.subject}</p>
                            )}
                            <p className="whitespace-pre-wrap">{msg.content}</p>
                            {msg.sender === 'tutor' && (
                              <div className="mt-2 flex gap-2">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => run(() => desk.rate(msg.id, true))}
                                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                    msg.helped === true ? 'bg-emerald-600 text-white' : 'bg-white text-emerald-700'
                                  }`}
                                >
                                  That helped
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => run(() => desk.rate(msg.id, false))}
                                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                    msg.helped === false ? 'bg-amber-500 text-white' : 'bg-white text-amber-700'
                                  }`}
                                >
                                  Still confused
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                      {busy && <p className="text-xs font-semibold text-slate-400">The tutor is thinking…</p>}
                      <div ref={chatEnd} />
                    </div>
                    <form onSubmit={send} className="space-y-2">
                      <select
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        aria-label="Subject"
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                      >
                        {DESK_SUBJECTS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                      <div className="flex gap-2">
                        <textarea
                          value={question}
                          onChange={(e) => setQuestion(e.target.value)}
                          rows={2}
                          maxLength={1500}
                          placeholder={isAdult ? `Ask alongside ${name}…` : 'Ask your tutor…'}
                          className="min-w-0 flex-1 resize-none rounded-lg border border-slate-200 px-3 py-2 text-sm"
                        />
                        <button type="submit" disabled={busy || !question.trim()} className="rounded-lg bg-primary px-4 text-sm font-black text-white disabled:opacity-50">
                          Ask
                        </button>
                      </div>
                    </form>
                    {isAdult && desk.messages.length > 0 && (
                      <button
                        type="button"
                        onClick={() => window.confirm(`Clear ${name}'s tutor history?`) && run(() => desk.clearHistory(), 'History cleared')}
                        className="text-xs font-bold text-slate-400 underline"
                      >
                        Clear {name}'s tutor history
                      </button>
                    )}
                  </>
                )}
              </section>
            )}

            {tab === 'work' && (
              <section className="space-y-3">
                <form onSubmit={addWork} className="playful-card space-y-2 p-4">
                  <p className="text-sm font-black text-slate-800">Add an assignment</p>
                  <input
                    value={work.title}
                    onChange={(e) => setWork((w) => ({ ...w, title: e.target.value }))}
                    placeholder="What is it? e.g. Fractions worksheet"
                    maxLength={200}
                    required
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={work.subject}
                      onChange={(e) => setWork((w) => ({ ...w, subject: e.target.value }))}
                      aria-label="Subject"
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      {DESK_SUBJECTS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={work.dueDate}
                      onChange={(e) => setWork((w) => ({ ...w, dueDate: e.target.value }))}
                      aria-label="Due date"
                      className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <input
                    value={work.notes}
                    onChange={(e) => setWork((w) => ({ ...w, notes: e.target.value }))}
                    placeholder="Notes (optional)"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <button type="submit" disabled={busy} className="w-full rounded-lg bg-primary py-2.5 text-sm font-black text-white disabled:opacity-50">
                    Add
                  </button>
                </form>

                {[['To do', todo], ['Done (last 2 weeks)', done]].map(([heading, list]) => (
                  <div key={heading} className="space-y-2">
                    <p className="text-xs font-black uppercase tracking-widest text-slate-400">{heading}</p>
                    {list.length === 0 && <p className="text-sm font-semibold text-slate-400">Nothing here</p>}
                    {list.map((a) => {
                      const due = a.status === 'todo' ? dueLabel(a.due_date, today) : null;
                      return (
                        <div key={a.id} className="flex items-start gap-3 rounded-xl border border-slate-100 bg-white p-3">
                          <input
                            type="checkbox"
                            aria-label={`${a.title} done`}
                            checked={a.status === 'done'}
                            onChange={() => run(() => desk.setDone(a.id, a.status !== 'done'), a.status !== 'done' ? 'Nice work!' : null)}
                            className="mt-1 size-5 accent-emerald-600"
                          />
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm font-bold ${a.status === 'done' ? 'text-slate-400 line-through' : 'text-slate-800'}`}>{a.title}</p>
                            <p className="text-xs font-semibold text-slate-500">
                              {a.subject}
                              {due && <span className={`ml-2 ${due.cls}`}>{due.text}</span>}
                            </p>
                            {a.notes && <p className="mt-1 text-xs text-slate-500">{a.notes}</p>}
                          </div>
                          <button
                            type="button"
                            onClick={() => run(() => desk.removeAssignment(a.id))}
                            aria-label={`Remove ${a.title}`}
                            className="px-1 text-slate-400 hover:text-rose-600"
                          >
                            <span className="material-symbols-outlined text-lg">close</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))}
                <p className="text-center text-xs text-slate-400">Linking school accounts to fill this in automatically is coming later.</p>
              </section>
            )}

            {tab === 'progress' && (
              <section className="space-y-3">
                <div className="playful-card p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-black text-slate-800">Learning profile</p>
                    {isAdult && !profile && (
                      <button type="button" onClick={editProfile} className="text-xs font-black text-primary">
                        Edit
                      </button>
                    )}
                  </div>
                  {profile ? (
                    <form onSubmit={saveProfile} className="mt-3 space-y-2">
                      <label className="block text-xs font-bold text-slate-500">
                        Grade
                        <input
                          value={profile.grade}
                          onChange={(e) => setProfile((p) => ({ ...p, grade: e.target.value }))}
                          placeholder="e.g. 4th grade"
                          maxLength={40}
                          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal text-slate-800"
                        />
                      </label>
                      <label className="block text-xs font-bold text-slate-500">
                        Learns best
                        <input
                          value={profile.learningStyle}
                          onChange={(e) => setProfile((p) => ({ ...p, learningStyle: e.target.value }))}
                          placeholder="e.g. with pictures and real-life examples"
                          maxLength={300}
                          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal text-slate-800"
                        />
                      </label>
                      <label className="block text-xs font-bold text-slate-500">
                        Extra practice on
                        <input
                          value={profile.focus}
                          onChange={(e) => setProfile((p) => ({ ...p, focus: e.target.value }))}
                          placeholder="e.g. times tables, reading out loud"
                          maxLength={500}
                          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal text-slate-800"
                        />
                      </label>
                      <div className="flex gap-2">
                        <button type="submit" disabled={busy} className="flex-1 rounded-lg bg-primary py-2 text-sm font-black text-white disabled:opacity-50">
                          Save
                        </button>
                        <button type="button" onClick={() => setProfile(null)} className="rounded-lg border border-slate-200 px-4 text-sm font-bold text-slate-600">
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <dl className="mt-2 space-y-1 text-sm">
                      {[
                        ['Grade', desk.profile?.grade],
                        ['Learns best', desk.profile?.learning_style],
                        ['Extra practice on', desk.profile?.focus],
                      ].map(([label, value]) => (
                        <div key={label} className="flex gap-2">
                          <dt className="w-32 shrink-0 font-bold text-slate-500">{label}</dt>
                          <dd className="text-slate-800">{value || <span className="text-slate-400">Not set</span>}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  <p className="mt-2 text-xs text-slate-400">The tutor uses this to pitch its help at the right level.</p>
                </div>

                <div className="playful-card p-4">
                  <p className="text-sm font-black text-slate-800">Where {isAdult ? `${name} needs` : 'you need'} more help</p>
                  <p className="text-xs text-slate-400">From the last 60 days of tutor questions and "Still confused" taps</p>
                  {desk.help.length === 0 ? (
                    <p className="mt-3 text-sm font-semibold text-slate-400">No tutor questions yet.</p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {desk.help.map((h) => (
                        <li key={h.subject} className="flex items-center gap-3">
                          <span className="w-28 shrink-0 text-sm font-bold text-slate-700">{h.subject}</span>
                          <span className="flex-1 text-xs text-slate-500">
                            {h.questions} {h.questions === 1 ? 'question' : 'questions'}
                            {h.helped > 0 && ` · ${h.helped} helped`}
                          </span>
                          {h.confused > 0 && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-black text-amber-800">
                              {h.confused} still confused
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
