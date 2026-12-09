import { useState } from 'react';
import useAnnouncements from '../hooks/useAnnouncements';

// The adults' "Family Announcement" button in Family Chat. The announcement goes
// to every member's Home and stays there until an adult clears it.
export default function AnnouncementComposer({ onSent }) {
  const { send } = useAnnouncements(true);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSending(true);
    setError('');
    const outcome = await send(text);
    setSending(false);
    if (!outcome.ok) {
      setError(outcome.message);
      return;
    }
    setText('');
    setOpen(false);
    onSent?.();
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-amber-300 bg-amber-50 px-4 py-3 text-sm font-black text-amber-800 hover:bg-amber-100"
      >
        <span className="material-symbols-outlined text-lg">campaign</span>
        Family Announcement
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border-2 border-amber-300 bg-amber-50 p-4">
      <label htmlFor="family-announcement" className="block text-sm font-black text-amber-800">Family Announcement</label>
      <textarea
        id="family-announcement"
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={1000}
        rows={3}
        placeholder="Everyone sees this on Home. Children must confirm it before they can use the rest of the app."
        className="w-full rounded-lg border border-amber-200 bg-white p-3 text-sm"
      />
      {error && <p className="text-sm font-semibold text-rose-600" role="alert">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 text-sm font-bold text-slate-600">Cancel</button>
        <button type="submit" disabled={sending} className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-black text-white disabled:opacity-60">
          {sending ? 'Sending…' : 'Send to the family'}
        </button>
      </div>
    </form>
  );
}
