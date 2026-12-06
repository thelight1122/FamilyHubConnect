export interface AvatarRecipe {
  bg: string;
  skin: string;
  hair: string;
  hairColor: string;
  eyes: string;
  outfit: string;
  accessory: string;
}

export const AVATAR_BACKDROPS = [
  { id: 'sky', label: 'Sky Blue', from: '#38bdf8', to: '#2563eb' },
  { id: 'sunset', label: 'Sunny Coral', from: '#fbbf24', to: '#f43f5e' },
  { id: 'mint', label: 'Emerald Mint', from: '#34d399', to: '#0d9488' },
  { id: 'violet', label: 'Cosmic Grape', from: '#a78bfa', to: '#6d28d9' },
  { id: 'rose', label: 'Bubblegum', from: '#f472b6', to: '#e11d48' },
] as const;

export const AVATAR_SKINS = [
  { id: 'porcelain', label: 'Porcelain', color: '#fde2d0', shade: '#efc3a8' },
  { id: 'peach', label: 'Warm Peach', color: '#f5c6a5', shade: '#df9f79' },
  { id: 'golden', label: 'Golden Tan', color: '#dfa477', shade: '#be7d4f' },
  { id: 'caramel', label: 'Caramel', color: '#b8764b', shade: '#92552f' },
  { id: 'espresso', label: 'Espresso', color: '#7a482b', shade: '#593019' },
] as const;

export const AVATAR_HAIRSTYLES = [
  { id: 'classic', label: 'Classic Swoop' },
  { id: 'curly', label: 'Curly Puff' },
  { id: 'spiky', label: 'Playful Spikes' },
  { id: 'bob', label: 'Cozy Bob' },
  { id: 'bun', label: 'Top Bun' },
  { id: 'bald', label: 'Smooth' },
] as const;

export const AVATAR_HAIR_COLORS = [
  { id: 'dark', label: 'Espresso', color: '#2e211b' },
  { id: 'chestnut', label: 'Chestnut', color: '#6b3e26' },
  { id: 'blonde', label: 'Golden', color: '#e6b84c' },
  { id: 'ginger', label: 'Copper', color: '#c95628' },
  { id: 'silver', label: 'Silver', color: '#cbd5e1' },
  { id: 'blue', label: 'Electric Blue', color: '#2563eb' },
] as const;

export const AVATAR_EYES = [
  { id: 'happy', label: 'Big Smile' },
  { id: 'wink', label: 'Playful Wink' },
  { id: 'star', label: 'Starry Eyes' },
  { id: 'chill', label: 'Cool Calm' },
] as const;

export const AVATAR_OUTFITS = [
  { id: 'blue', label: 'Hero Blue', color: '#2563eb' },
  { id: 'coral', label: 'Coral Red', color: '#f43f5e' },
  { id: 'emerald', label: 'Forest Green', color: '#10b981' },
  { id: 'amber', label: 'Sunny Gold', color: '#f59e0b' },
  { id: 'violet', label: 'Royal Purple', color: '#8b5cf6' },
] as const;

export const AVATAR_ACCESSORIES = [
  { id: 'none', label: 'None' },
  { id: 'glasses', label: 'Round Glasses' },
  { id: 'shades', label: 'Cool Shades' },
  { id: 'cap', label: 'Baseball Cap' },
  { id: 'crown', label: 'Star Crown' },
] as const;

export const DEFAULT_AVATAR_RECIPE: AvatarRecipe = {
  bg: 'sky',
  skin: 'peach',
  hair: 'classic',
  hairColor: 'dark',
  eyes: 'happy',
  outfit: 'blue',
  accessory: 'none',
};

export function seededAvatarRecipe(seed = ''): AvatarRecipe {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return {
    bg: AVATAR_BACKDROPS[hash % AVATAR_BACKDROPS.length].id,
    skin: AVATAR_SKINS[(hash >>> 3) % AVATAR_SKINS.length].id,
    hair: AVATAR_HAIRSTYLES[(hash >>> 6) % AVATAR_HAIRSTYLES.length].id,
    hairColor: AVATAR_HAIR_COLORS[(hash >>> 9) % AVATAR_HAIR_COLORS.length].id,
    eyes: AVATAR_EYES[(hash >>> 12) % AVATAR_EYES.length].id,
    outfit: AVATAR_OUTFITS[(hash >>> 15) % AVATAR_OUTFITS.length].id,
    accessory: 'none',
  };
}

export function parseAvatarUrl(avatarUrl?: string | null, fallbackSeed = ''): AvatarRecipe {
  if (avatarUrl && avatarUrl.startsWith('avatar:v1:')) {
    try {
      const parsed = JSON.parse(avatarUrl.slice('avatar:v1:'.length)) as Partial<AvatarRecipe>;
      return {
        bg: AVATAR_BACKDROPS.some((b) => b.id === parsed.bg) ? parsed.bg! : DEFAULT_AVATAR_RECIPE.bg,
        skin: AVATAR_SKINS.some((s) => s.id === parsed.skin) ? parsed.skin! : DEFAULT_AVATAR_RECIPE.skin,
        hair: AVATAR_HAIRSTYLES.some((h) => h.id === parsed.hair) ? parsed.hair! : DEFAULT_AVATAR_RECIPE.hair,
        hairColor: AVATAR_HAIR_COLORS.some((c) => c.id === parsed.hairColor) ? parsed.hairColor! : DEFAULT_AVATAR_RECIPE.hairColor,
        eyes: AVATAR_EYES.some((e) => e.id === parsed.eyes) ? parsed.eyes! : DEFAULT_AVATAR_RECIPE.eyes,
        outfit: AVATAR_OUTFITS.some((o) => o.id === parsed.outfit) ? parsed.outfit! : DEFAULT_AVATAR_RECIPE.outfit,
        accessory: AVATAR_ACCESSORIES.some((a) => a.id === parsed.accessory) ? parsed.accessory! : DEFAULT_AVATAR_RECIPE.accessory,
      };
    } catch {
      // Fallback below
    }
  }
  return fallbackSeed ? seededAvatarRecipe(fallbackSeed) : DEFAULT_AVATAR_RECIPE;
}

export function serializeAvatarRecipe(recipe: AvatarRecipe): string {
  return `avatar:v1:${JSON.stringify(recipe)}`;
}

export function renderAvatarSvg(recipe: AvatarRecipe, uid = 'av'): string {
  const bg = AVATAR_BACKDROPS.find((b) => b.id === recipe.bg) ?? AVATAR_BACKDROPS[0];
  const skin = AVATAR_SKINS.find((s) => s.id === recipe.skin) ?? AVATAR_SKINS[1];
  const hairCol = (AVATAR_HAIR_COLORS.find((c) => c.id === recipe.hairColor) ?? AVATAR_HAIR_COLORS[0]).color;
  const outfitCol = (AVATAR_OUTFITS.find((o) => o.id === recipe.outfit) ?? AVATAR_OUTFITS[0]).color;

  const backHair =
    recipe.hair === 'bob'
      ? `<path d="M24 58 C22 40 30 22 50 22 C70 22 78 40 76 58 L74 72 C68 76 32 76 26 72 Z" fill="${hairCol}" />`
      : recipe.hair === 'curly'
        ? `<circle cx="30" cy="40" r="14" fill="${hairCol}" /><circle cx="70" cy="40" r="14" fill="${hairCol}" /><circle cx="50" cy="24" r="16" fill="${hairCol}" /><circle cx="34" cy="28" r="13" fill="${hairCol}" /><circle cx="66" cy="28" r="13" fill="${hairCol}" />`
        : recipe.hair === 'bun'
          ? `<circle cx="50" cy="18" r="13" fill="${hairCol}" />`
          : '';

  const frontHair =
    recipe.hair === 'bald'
      ? ''
      : recipe.hair === 'spiky'
        ? `<path d="M26 44 C26 24 38 18 50 18 C62 18 74 24 74 44 L67 34 L58 39 L50 28 L42 39 L33 34 Z" fill="${hairCol}" />`
        : recipe.hair === 'curly'
          ? `<path d="M28 41 C31 28 42 24 50 26 C58 24 69 28 72 41 C65 34 35 34 28 41 Z" fill="${hairCol}" />`
          : `<path d="M26 45 C26 24 38 19 50 19 C63 19 74 25 74 45 C66 35 55 34 45 36 C36 38 30 41 26 45 Z" fill="${hairCol}" />`;

  const eyesSvg =
    recipe.eyes === 'wink'
      ? `<ellipse cx="40" cy="52" rx="4.2" ry="5" fill="#1e293b" />
         <circle cx="38.7" cy="50.2" r="1.5" fill="#ffffff" />
         <path d="M55 52 Q60 47 65 52" stroke="#1e293b" stroke-width="3.2" stroke-linecap="round" fill="none" />`
      : recipe.eyes === 'star'
        ? `<ellipse cx="40" cy="52" rx="4.6" ry="5.4" fill="#1e293b" />
           <ellipse cx="60" cy="52" rx="4.6" ry="5.4" fill="#1e293b" />
           <circle cx="38.5" cy="50" r="1.8" fill="#fde047" />
           <circle cx="58.5" cy="50" r="1.8" fill="#fde047" />`
        : recipe.eyes === 'chill'
          ? `<path d="M35 52 Q40 49 45 52" stroke="#1e293b" stroke-width="3" stroke-linecap="round" fill="none" />
             <path d="M55 52 Q60 49 65 52" stroke="#1e293b" stroke-width="3" stroke-linecap="round" fill="none" />`
          : `<ellipse cx="40" cy="52" rx="4.4" ry="5.2" fill="#1e293b" />
             <ellipse cx="60" cy="52" rx="4.4" ry="5.2" fill="#1e293b" />
             <circle cx="38.6" cy="50.1" r="1.6" fill="#ffffff" />
             <circle cx="58.6" cy="50.1" r="1.6" fill="#ffffff" />`;

  const accessorySvg =
    recipe.accessory === 'glasses'
      ? `<circle cx="40" cy="52" r="8.5" fill="none" stroke="#1e293b" stroke-width="2.5" />
         <circle cx="60" cy="52" r="8.5" fill="none" stroke="#1e293b" stroke-width="2.5" />
         <line x1="48.5" y1="52" x2="51.5" y2="52" stroke="#1e293b" stroke-width="2.5" />`
      : recipe.accessory === 'shades'
        ? `<rect x="30" y="46" width="18" height="12" rx="5" fill="#0f172a" />
           <rect x="52" y="46" width="18" height="12" rx="5" fill="#0f172a" />
           <line x1="48" y1="51" x2="52" y2="51" stroke="#0f172a" stroke-width="3" />
           <line x1="33" y1="49" x2="39" y2="49" stroke="#ffffff" stroke-width="1.5" opacity="0.55" stroke-linecap="round" />`
        : recipe.accessory === 'cap'
          ? `<path d="M25 37 C26 20 38 14 50 14 C62 14 74 20 75 37 Z" fill="#ef4444" />
             <path d="M23 36 Q50 30 82 38 Q56 41 23 36 Z" fill="#b91c1c" />`
          : recipe.accessory === 'crown'
            ? `<path d="M33 27 L37 14 L45 22 L50 11 L55 22 L63 14 L67 27 Z" fill="#fbbf24" stroke="#f59e0b" stroke-width="1.5" stroke-linejoin="round" />`
            : '';

  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" style="display:block;width:100%;height:100%">
    <defs>
      <linearGradient id="${uid}-bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg.from}" />
        <stop offset="100%" stop-color="${bg.to}" />
      </linearGradient>
      <radialGradient id="${uid}-face" cx="38%" cy="32%" r="70%">
        <stop offset="0%" stop-color="${skin.color}" />
        <stop offset="100%" stop-color="${skin.shade}" />
      </radialGradient>
    </defs>
    <rect width="100" height="100" rx="50" fill="url(#${uid}-bg)" />
    <ellipse cx="50" cy="18" rx="34" ry="12" fill="#ffffff" opacity="0.22" />
    ${backHair}
    <path d="M22 98 C24 77 35 72 50 72 C65 72 76 77 78 98 Z" fill="${outfitCol}" />
    <rect x="44" y="66" width="12" height="12" rx="5" fill="${skin.shade}" />
    <circle cx="26" cy="53" r="5.5" fill="${skin.shade}" />
    <circle cx="74" cy="53" r="5.5" fill="${skin.shade}" />
    <ellipse cx="50" cy="50" rx="23" ry="25" fill="url(#${uid}-face)" />
    <ellipse cx="35" cy="58" rx="4.5" ry="2.6" fill="#fb7185" opacity="0.35" />
    <ellipse cx="65" cy="58" rx="4.5" ry="2.6" fill="#fb7185" opacity="0.35" />
    ${eyesSvg}
    <path d="M43 62 Q50 68 57 62" stroke="#9a3412" stroke-width="2.8" stroke-linecap="round" fill="none" />
    ${frontHair}
    ${accessorySvg}
  </svg>`;
}
