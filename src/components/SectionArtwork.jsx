import { useState } from 'react';

/**
 * Renders the pre-generated 3D Pixar-style family scene WebP artwork in its native 4:3 aspect ratio
 * inside a sculpted 3D frame with subtle hover depth. Decorative only.
 */
export default function SectionArtwork({ asset, eager = false, className = '' }) {
  const [failed, setFailed] = useState(false);
  if (failed || !asset || !/^[a-z][a-z0-9-]*$/.test(asset)) return null;

  return (
    <div
      className={`overflow-hidden rounded-3xl border-2 border-white/80 shadow-lifted bg-amber-50/40 pixar-card-3d ${className}`}
    >
      <img
        src={`/illustrations/family-hub/fhc-${asset}-v01.webp`}
        alt=""
        width={768}
        height={576}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        onError={() => setFailed(true)}
        className="block w-full h-auto object-cover"
      />
    </div>
  );
}
