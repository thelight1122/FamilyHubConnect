import { useState } from 'react';

export default function FamilyMedia({ url, loading, audio = false, label, className }) {
  const [failedUrl, setFailedUrl] = useState(null);

  if (loading) return <p role="status" className="p-3 text-sm text-slate-500">Loading media…</p>;
  if (!url || failedUrl === url) {
    return <p role="status" className="p-3 text-sm text-rose-700">Could not load this {audio ? 'recording' : 'photo'}. Reload the page to try again.</p>;
  }

  const onError = () => setFailedUrl(url);
  return audio
    ? <audio controls src={url} aria-label={label} onError={onError} className={className} />
    : <img src={url} alt={label} onError={onError} className={className} />;
}
