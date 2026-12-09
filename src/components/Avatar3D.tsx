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
 * Renders a character avatar in the app's glossy 3D tile style, from a saved recipe or a deterministic seed.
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
      className={`${sizeClass} shrink-0 drop-shadow-[0_6px_10px_rgba(15,23,42,0.18)] ${animate ? 'animate-pixar-float' : ''} ${className}`}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}
