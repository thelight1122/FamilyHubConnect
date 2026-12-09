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

// Mixes a #rrggbb colour toward white (amount > 0) or black (amount < 0).
function tint(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const target = amount > 0 ? 255 : 0;
  const a = Math.abs(amount);
  const ch = (v: number) => Math.round(v + (target - v) * a);
  const r = ch((n >> 16) & 255), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

// "Glossy Toy" style: the same rounded tile, chunky bottom edge and shiny top as
// the app's 3D icons, with a shaded face, glossy hair and sparkly eyes.
export function renderAvatarSvg(recipe: AvatarRecipe, uid = 'av'): string {
  const bg = AVATAR_BACKDROPS.find((b) => b.id === recipe.bg) ?? AVATAR_BACKDROPS[0];
  const skin = AVATAR_SKINS.find((s) => s.id === recipe.skin) ?? AVATAR_SKINS[1];
  const hairCol = (AVATAR_HAIR_COLORS.find((c) => c.id === recipe.hairColor) ?? AVATAR_HAIR_COLORS[0]).color;
  const outfitCol = (AVATAR_OUTFITS.find((o) => o.id === recipe.outfit) ?? AVATAR_OUTFITS[0]).color;
  const hair = `url(#${uid}-hair)`;
  const iris = '#3b2314';

  const backHair =
    recipe.hair === 'bob'
      ? `<path d="M23 58 C21 38 30 21 50 21 C70 21 79 38 77 58 L75 74 C68 79 32 79 25 74 Z" fill="${hair}" />`
      : recipe.hair === 'curly'
        ? `<circle cx="28" cy="42" r="13" fill="${hair}" /><circle cx="72" cy="42" r="13" fill="${hair}" /><circle cx="50" cy="22" r="15" fill="${hair}" /><circle cx="33" cy="27" r="12" fill="${hair}" /><circle cx="67" cy="27" r="12" fill="${hair}" />`
        : recipe.hair === 'bun'
          ? `<circle cx="50" cy="17" r="12" fill="${hair}" /><ellipse cx="46" cy="13" rx="4" ry="2" fill="#ffffff" opacity="0.3" />`
          : '';

  const frontHair =
    recipe.hair === 'bald'
      ? `<ellipse cx="42" cy="32" rx="8" ry="4" fill="#ffffff" opacity="0.28" transform="rotate(-20 42 32)" />`
      : recipe.hair === 'spiky'
        ? `<path d="M26 44 C26 23 38 17 50 17 C62 17 74 23 74 44 L67 33 L58 38 L50 26 L42 38 L33 33 Z" fill="${hair}" />`
        : recipe.hair === 'curly'
          ? `<path d="M28 42 C31 28 42 24 50 26 C58 24 69 28 72 42 C65 34 35 34 28 42 Z" fill="${hair}" />`
          : `<path d="M26 45 C26 23 38 18 50 18 C63 18 74 24 74 45 C66 35 55 34 45 36 C36 38 30 41 26 45 Z" fill="${hair}" />`;
  const hairShine = recipe.hair === 'bald' ? '' : `<path d="M38 24 Q46 20 55 22" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" fill="none" opacity="0.35" />`;

  const openEye = (cx: number, sparkle: string) =>
    `<ellipse cx="${cx}" cy="51" rx="6" ry="7" fill="#ffffff" />
     <circle cx="${cx + 1}" cy="52.5" r="4" fill="${iris}" />
     <circle cx="${cx + 2.4}" cy="50.2" r="1.6" fill="${sparkle}" />
     <circle cx="${cx - 0.6}" cy="54.6" r="0.8" fill="#ffffff" opacity="0.8" />`;
  const eyesSvg =
    recipe.eyes === 'wink'
      ? `${openEye(40, '#ffffff')}
         <path d="M54 52 Q60 46 66 52" stroke="${iris}" stroke-width="3" stroke-linecap="round" fill="none" />`
      : recipe.eyes === 'star'
        ? `${openEye(40, '#fde047')}${openEye(60, '#fde047')}`
        : recipe.eyes === 'chill'
          ? `<path d="M34 52 Q40 48.5 46 52" stroke="${iris}" stroke-width="3" stroke-linecap="round" fill="none" />
             <path d="M54 52 Q60 48.5 66 52" stroke="${iris}" stroke-width="3" stroke-linecap="round" fill="none" />`
          : `${openEye(40, '#ffffff')}${openEye(60, '#ffffff')}`;

  const accessorySvg =
    recipe.accessory === 'glasses'
      ? `<circle cx="40" cy="52" r="9" fill="#ffffff" fill-opacity="0.15" stroke="#1e293b" stroke-width="2.5" />
         <circle cx="60" cy="52" r="9" fill="#ffffff" fill-opacity="0.15" stroke="#1e293b" stroke-width="2.5" />
         <line x1="49" y1="52" x2="51" y2="52" stroke="#1e293b" stroke-width="2.5" />`
      : recipe.accessory === 'shades'
        ? `<rect x="30" y="45" width="18" height="13" rx="5" fill="#0f172a" />
           <rect x="52" y="45" width="18" height="13" rx="5" fill="#0f172a" />
           <line x1="48" y1="50" x2="52" y2="50" stroke="#0f172a" stroke-width="3" />
           <line x1="33" y1="48.5" x2="40" y2="48.5" stroke="#ffffff" stroke-width="1.6" opacity="0.6" stroke-linecap="round" />
           <line x1="55" y1="48.5" x2="62" y2="48.5" stroke="#ffffff" stroke-width="1.6" opacity="0.6" stroke-linecap="round" />`
        : recipe.accessory === 'cap'
          ? `<path d="M25 37 C26 19 38 13 50 13 C62 13 74 19 75 37 Z" fill="#ef4444" />
             <path d="M23 36 Q50 30 82 38 Q56 41 23 36 Z" fill="#b91c1c" />
             <ellipse cx="42" cy="20" rx="8" ry="3" fill="#ffffff" opacity="0.3" />`
          : recipe.accessory === 'crown'
            ? `<path d="M33 27 L37 13 L45 21 L50 10 L55 21 L63 13 L67 27 Z" fill="url(#${uid}-gold)" stroke="#d97706" stroke-width="1.5" stroke-linejoin="round" />
               <circle cx="50" cy="21" r="2" fill="#f43f5e" />`
            : '';

  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" style="display:block;width:100%;height:100%">
    <defs>
      <linearGradient id="${uid}-bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg.from}" />
        <stop offset="100%" stop-color="${bg.to}" />
      </linearGradient>
      <linearGradient id="${uid}-gloss" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.5" />
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
      </linearGradient>
      <radialGradient id="${uid}-face" cx="40%" cy="34%" r="72%">
        <stop offset="0%" stop-color="${tint(skin.color, 0.35)}" />
        <stop offset="65%" stop-color="${skin.color}" />
        <stop offset="100%" stop-color="${skin.shade}" />
      </radialGradient>
      <radialGradient id="${uid}-hair" cx="35%" cy="25%" r="80%">
        <stop offset="0%" stop-color="${tint(hairCol, 0.3)}" />
        <stop offset="100%" stop-color="${tint(hairCol, -0.35)}" />
      </radialGradient>
      <linearGradient id="${uid}-shirt" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${tint(outfitCol, 0.3)}" />
        <stop offset="100%" stop-color="${tint(outfitCol, -0.2)}" />
      </linearGradient>
      <linearGradient id="${uid}-gold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#fef08a" />
        <stop offset="100%" stop-color="#f59e0b" />
      </linearGradient>
      <clipPath id="${uid}-tile"><rect x="0" y="0" width="100" height="95" rx="24" /></clipPath>
    </defs>
    <rect x="0" y="5" width="100" height="95" rx="24" fill="${tint(bg.to, -0.35)}" />
    <rect x="0" y="0" width="100" height="95" rx="24" fill="url(#${uid}-bg)" />
    <g clip-path="url(#${uid}-tile)">
      ${backHair}
      <path d="M20 97 C22 76 34 71 50 71 C66 71 78 76 80 97 Z" fill="url(#${uid}-shirt)" />
      <rect x="44" y="65" width="12" height="12" rx="5" fill="${skin.shade}" />
      <circle cx="26" cy="53" r="5.5" fill="${skin.shade}" />
      <circle cx="74" cy="53" r="5.5" fill="${skin.shade}" />
      <ellipse cx="50" cy="50" rx="24" ry="25.5" fill="url(#${uid}-face)" />
      <ellipse cx="34" cy="60" rx="5" ry="3" fill="#fb7185" opacity="0.4" />
      <ellipse cx="66" cy="60" rx="5" ry="3" fill="#fb7185" opacity="0.4" />
      ${eyesSvg}
      <path d="M43 62 Q50 69 57 62 Z" fill="#ffffff" stroke="#9a3412" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" />
      ${frontHair}
      ${hairShine}
      ${accessorySvg}
      <path d="M12 3 H88 Q97 3 97 14 L97 26 Q50 14 3 26 L3 14 Q3 3 12 3 Z" fill="url(#${uid}-gloss)" />
    </g>
  </svg>`;
}
