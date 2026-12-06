import { useEffect, useId, useRef, useState } from 'react';
import type { Avatar, Catalog, Pending, Recipe, Services } from './types';
import './avatar-studio.css';

type Props = {
  subjectKey: string; catalog: Catalog; value: Avatar | null; initialRecipe: Recipe;
  services: Services; pending: Pending | null;
  // This synchronous host callback retains the request across dialog remounts.
  // Store by authenticated subject; hydrate it before allowing a new save.
  rememberPending: (pending: Pending | null) => void;
  onSaved: (avatar: Avatar) => void; onClose: () => void;
};
export default function AvatarStudio(props: Props) {
  return <Editor key={JSON.stringify([props.subjectKey, props.catalog.version,
    props.catalog.rendererVersion])} {...props} />;
}
function Editor({ subjectKey, catalog, value, initialRecipe, services, pending,
  rememberPending, onSaved, onClose }: Props) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const alive = useRef(false);
  const busyRef = useRef(false);
  const pendingMatches = Boolean(pending && pending.subjectKey === subjectKey &&
    pending.catalogVersion === catalog.version && pending.rendererVersion === catalog.rendererVersion);
  const active = useRef<Pending | null>(pendingMatches ? pending : null);
  const [draft, setDraft] = useState<Recipe>(() => ({ ...((pendingMatches ? pending?.request.recipe : null) ?? value?.recipe ?? initialRecipe) }));
  const [revision, setRevision] = useState(value?.revision ?? null);
  const [busy, setBusy] = useState(false);
  const [unresolved, setUnresolved] = useState(Boolean(pending));
  const [conflict, setConflict] = useState<{ latest: Avatar | null } | null>(null);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<{ recipe: Recipe; url: string } | null>(null);
  const [previewMessage, setPreviewMessage] = useState('Preparing preview…');
  const previewGeneration = useRef(0);
  const issue = catalog.validate(draft);
  const mismatchedPending = Boolean(pending && (pending.subjectKey !== subjectKey ||
    pending.catalogVersion !== catalog.version || pending.rendererVersion !== catalog.rendererVersion));
  const propRevision = value?.revision ?? null;
  const [observedRevision, setObservedRevision] = useState(propRevision);
  const [externalChange, setExternalChange] = useState(false);
  // Guarded prop adjustment: track incoming changes separately from the CAS base.
  if (propRevision !== observedRevision) {
    setObservedRevision(propRevision);
    setExternalChange(propRevision !== revision);
  }
  const blocked = busy || unresolved || mismatchedPending;

  useEffect(() => {
    alive.current = true;
    const previous = document.activeElement;
    const element = dialog.current!;
    if (!element.open) element.showModal();
    return () => {
      alive.current = false;
      element.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  useEffect(() => {
    const generation = ++previewGeneration.current;
    const controller = new AbortController();
    let url: string | null = null;
    const error = catalog.validate(draft);
    if (!error) {
      Promise.resolve().then(() => services.preview(draft, controller.signal)).then(async blob => {
        if (!alive.current || controller.signal.aborted || generation !== previewGeneration.current) return;
        if (!['image/png', 'image/webp'].includes(blob.type) || blob.size > 131072) {
          throw new Error('Invalid preview output');
        }
        const decoded = await createImageBitmap(blob);
        const validDimensions = decoded.width === 256 && decoded.height === 256;
        decoded.close();
        if (!validDimensions) throw new Error('Invalid preview dimensions');
        if (!alive.current || controller.signal.aborted || generation !== previewGeneration.current) return;
        url = URL.createObjectURL(blob);
        setPreview({ recipe: draft, url });
        setPreviewMessage('');
      }).catch(() => {
        if (!controller.signal.aborted && alive.current && generation === previewGeneration.current) {
          setPreviewMessage('Preview unavailable. Try another selection or reopen the studio.');
        }
      });
    }
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [draft, services, catalog]);

  async function execute(recover: boolean, retry = false) {
    if (busyRef.current || mismatchedPending) return;
    if (!recover && !retry && (issue || unresolved || conflict || externalChange)) return;
    const operation: Pending = active.current ?? {
      subjectKey, catalogVersion: catalog.version, rendererVersion: catalog.rendererVersion,
      request: { operationId: crypto.randomUUID(), expectedRevision: revision, recipe: { ...draft } },
    };
    if (operation.subjectKey !== subjectKey) return;
    busyRef.current = true;
    setBusy(true);
    try {
      rememberPending(operation); // Persist before dispatch. If this throws, no request is sent.
      active.current = operation;
    } catch {
      busyRef.current = false; setBusy(false);
      setMessage('Could not retain the pending save. Nothing was sent.'); return;
    }
    let outcome;
    try {
      outcome = recover ? await services.status(operation.request.operationId) :
        await services.save(operation.request);
    } catch { outcome = { kind: 'pending' as const }; }
    if (!alive.current) return; // Host retains the operation for recovery after remount.
    busyRef.current = false; setBusy(false);
    if (outcome.kind === 'pending') {
      setUnresolved(true); setMessage('Save outcome is not confirmed. Check its status before editing again.'); return;
    }
    try { rememberPending(null); } catch {
      setUnresolved(true); setMessage('Could not clear the recovery record. Check status again.'); return;
    }
    active.current = null; setUnresolved(false);
    if (outcome.kind === 'saved') {
      setRevision(outcome.avatar.revision); setDraft(outcome.avatar.recipe);
      setConflict(null); setMessage('Avatar saved.');
      // Host notification is separate from persistence; callback errors never imply a failed save.
      try { onSaved(outcome.avatar); } catch { setMessage('Avatar saved. Reopen your profile to refresh it.'); }
    } else if (outcome.kind === 'conflict') {
      setConflict({ latest: outcome.latest }); setMessage('Your saved avatar changed. Your draft is still here.');
    } else { setMessage(outcome.message); }
  }
  function close() { onClose(); } // Host keeps pending record even when this UI closes.
  return <dialog ref={dialog} className="fhc-avatar-studio" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); close(); }}>
    <header><h2 id={titleId}>My Avatar</h2><button type="button" onClick={close} autoFocus>Close</button></header>
    <div className="fhc-avatar-preview" aria-label="Avatar preview">
      {preview?.recipe === draft ? <img src={preview.url} alt="Your avatar preview" /> :
        <span>{issue || previewMessage || 'Preparing preview…'}</span>}
    </div>
    <fieldset disabled={blocked}><legend>Make it yours</legend>
      {catalog.fields.map(field => <label key={field.id}>{field.label}
        <select value={draft[field.id] ?? ''} onChange={event => {
          setDraft({ ...draft, [field.id]: event.target.value || null }); setMessage('');
        }}>
          {field.options.map(option => <option key={option.id ?? ''} value={option.id ?? ''}>{option.label}</option>)}
        </select>
      </label>)}
    </fieldset>
    {issue && <p role="alert">{issue}</p>}
    {mismatchedPending && <p role="alert">A save belongs to another subject or catalog. The host must recover it in its original context.</p>}
    {externalChange && !conflict && <p role="status">Your profile changed elsewhere. Close and reopen to load it before saving.</p>}
    {conflict && <div role="status"><p>{message}</p>
      <button type="button" disabled={blocked} onClick={() => {
        setRevision(conflict.latest?.revision ?? null); setConflict(null); setExternalChange(false);
      }}>Keep my draft and use latest revision</button>
      <button type="button" disabled={blocked} onClick={() => {
        setDraft(conflict.latest?.recipe ?? initialRecipe);
        setRevision(conflict.latest?.revision ?? null); setConflict(null);
      }}>Load saved avatar</button>
    </div>}
    <p role="status" aria-live="polite">{message}</p>
    <footer>{unresolved ?
      <div><button type="button" disabled={busy || mismatchedPending} onClick={() => void execute(true)}>Check save status</button>
        <button type="button" disabled={busy || mismatchedPending} onClick={() => void execute(false, true)}>Retry same save</button></div> :
      <button type="button" disabled={blocked || Boolean(issue) || Boolean(conflict) || externalChange}
        onClick={() => void execute(false)}>{busy ? 'Saving…' : 'Save avatar'}</button>}
    </footer>
  </dialog>;
}
