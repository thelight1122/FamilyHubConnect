import { useEffect, useState } from 'react';

// A family photo or voice memo. Tapping a photo opens it full screen; Close,
// a tap outside the photo, or Escape closes it.
export default function FamilyMedia({ url, loading, audio = false, label, className, frameClassName = 'block w-full' }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const [enlarged, setEnlarged] = useState(false);

  useEffect(() => {
    if (!enlarged) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setEnlarged(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enlarged]);

  if (loading) return <p role="status" className="p-3 text-sm text-slate-500">Loading media…</p>;
  if (!url || failedUrl === url) {
    return <p role="status" className="p-3 text-sm text-rose-700">Could not load this {audio ? 'recording' : 'photo'}. Reload the page to try again.</p>;
  }

  const onError = () => setFailedUrl(url);
  if (audio) return <audio controls src={url} aria-label={label} onError={onError} className={className} />;

  return (
    <>
      <button type="button" onClick={() => setEnlarged(true)} aria-label={`Open ${label ?? 'photo'} full size`} className={`${frameClassName} cursor-zoom-in p-0`}>
        <img src={url} alt={label} onError={onError} className={className} />
      </button>
      {enlarged && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={label ?? 'Photo'}
          onClick={() => setEnlarged(false)}
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/85 p-4"
        >
          <img src={url} alt={label} onClick={(e) => e.stopPropagation()} className="max-h-full max-w-full rounded-lg object-contain" />
          <button
            type="button"
            onClick={() => setEnlarged(false)}
            autoFocus
            className="absolute right-4 top-4 flex size-10 items-center justify-center rounded-full bg-white/90 text-slate-800"
            aria-label="Close photo"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
      )}
    </>
  );
}
