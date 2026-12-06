import { useId } from 'react';
import { parseAvatarUrl, renderAvatarSvg, type AvatarRecipe } from '../lib/avatar';

interface Avatar3DProps {
  avatarUrl?: string | null;
  recipe?: AvatarRecipe;
  seed?: string;
  name?: string;
  sizeClass?: string;
  className?: string;
  animate?: boolean;
}

/**
 * Renders a sculpted 3D Pixar-style character avatar from a saved recipe or deterministic seed.
 */
export default function Avatar3D({
  avatarUrl,
  recipe,
  seed = '',
  name = '',
  sizeClass = 'size-11',
  className = '',
  animate = false,
}: Avatar3DProps) {
  const uid = useId().replace(/:/g, '');
  const resolved = recipe ?? parseAvatarUrl(avatarUrl, seed || name);
  const svgMarkup = renderAvatarSvg(resolved, uid);

  return (
    <div
      title={name || undefined}
      className={`${sizeClass} rounded-full overflow-hidden border-2 border-white shadow-[0_4px_0_rgba(148,163,184,0.4),0_8px_16px_rgba(15,23,42,0.16)] shrink-0 ${animate ? 'animate-pixar-float' : ''} ${className}`}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}
