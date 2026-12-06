import { useState } from 'react';
import './avatar-studio.css';
type Props = { id?: string; name: string; portraitSrc?: string; onEdit: () => void };
export default function AvatarOrb({ id, name, portraitSrc, onEdit }: Props) {
  // portraitSrc comes from the host's trusted portrait resolver, never recipe input.
  return <button id={id} type="button" className="fhc-avatar-orb"
    aria-label="Edit my avatar" title="My Avatar" onClick={onEdit}>
    <Portrait key={portraitSrc ?? ''} name={name} src={portraitSrc} />
  </button>;
}
function Portrait({ name, src }: { name: string; src?: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed ? <img src={src} alt="" onError={() => setFailed(true)} /> :
    <span aria-hidden="true">{name.trim().slice(0, 1).toUpperCase() || '•'}</span>;
}
