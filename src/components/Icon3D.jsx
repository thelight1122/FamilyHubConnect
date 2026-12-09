import { useId } from 'react';

const ICON_THEMES = {
  home: { bg: 'from-sky-400 via-blue-500 to-indigo-600', lip: 'shadow-[0_6px_0_#1d4ed8,0_14px_24px_rgba(37,99,235,0.32)]' },
  map: { bg: 'from-emerald-300 via-emerald-500 to-teal-600', lip: 'shadow-[0_6px_0_#0f766e,0_14px_24px_rgba(16,185,129,0.32)]' },
  chores: { bg: 'from-amber-300 via-amber-500 to-orange-500', lip: 'shadow-[0_6px_0_#c2410c,0_14px_24px_rgba(245,158,11,0.34)]' },
  wallet: { bg: 'from-violet-400 via-purple-500 to-indigo-600', lip: 'shadow-[0_6px_0_#5b21b6,0_14px_24px_rgba(139,92,246,0.34)]' },
  family: { bg: 'from-rose-400 via-pink-500 to-coral', lip: 'shadow-[0_6px_0_#be123c,0_14px_24px_rgba(244,63,94,0.32)]' },
  more: { bg: 'from-cyan-400 via-sky-500 to-blue-600', lip: 'shadow-[0_6px_0_#0369a1,0_14px_24px_rgba(14,165,233,0.32)]' },
  pets: { bg: 'from-amber-300 via-orange-400 to-rose-400', lip: 'shadow-[0_6px_0_#c2410c,0_12px_20px_rgba(249,115,22,0.28)]' },
  health: { bg: 'from-emerald-400 via-green-500 to-teal-600', lip: 'shadow-[0_6px_0_#15803d,0_12px_20px_rgba(34,197,94,0.28)]' },
  assistant: { bg: 'from-sky-400 via-blue-500 to-violet-500', lip: 'shadow-[0_6px_0_#3730a3,0_12px_20px_rgba(99,102,241,0.28)]' },
  timeline: { bg: 'from-rose-400 via-pink-500 to-purple-500', lip: 'shadow-[0_6px_0_#9d174d,0_12px_20px_rgba(236,72,153,0.28)]' },
  constitution: { bg: 'from-indigo-400 via-violet-500 to-purple-600', lip: 'shadow-[0_6px_0_#4c1d95,0_12px_20px_rgba(124,58,237,0.28)]' },
  court: { bg: 'from-orange-400 via-amber-500 to-red-500', lip: 'shadow-[0_6px_0_#b45309,0_12px_20px_rgba(245,158,11,0.28)]' },
  creator: { bg: 'from-fuchsia-400 via-pink-500 to-violet-600', lip: 'shadow-[0_6px_0_#86198f,0_12px_20px_rgba(217,70,239,0.28)]' },
  governance: { bg: 'from-teal-400 via-cyan-500 to-blue-600', lip: 'shadow-[0_6px_0_#155e75,0_12px_20px_rgba(6,182,212,0.28)]' },
  meals: { bg: 'from-orange-300 via-orange-500 to-red-500', lip: 'shadow-[0_6px_0_#9a3412,0_12px_20px_rgba(249,115,22,0.28)]' },
  desk: { bg: 'from-sky-300 via-sky-500 to-indigo-500', lip: 'shadow-[0_6px_0_#1e3a8a,0_12px_20px_rgba(14,165,233,0.28)]' },
  calendar: { bg: 'from-rose-400 via-pink-500 to-fuchsia-600', lip: 'shadow-[0_6px_0_#9d174d,0_12px_20px_rgba(236,72,153,0.28)]' },
  transparency: { bg: 'from-slate-400 via-slate-600 to-slate-700', lip: 'shadow-[0_6px_0_#334155,0_12px_20px_rgba(71,85,105,0.28)]' },
  bank: { bg: 'from-teal-300 via-emerald-500 to-green-600', lip: 'shadow-[0_6px_0_#065f46,0_12px_20px_rgba(16,185,129,0.28)]' },
  chat: { bg: 'from-rose-300 via-rose-500 to-pink-600', lip: 'shadow-[0_6px_0_#9f1239,0_12px_20px_rgba(244,63,94,0.28)]' },
  sports: { bg: 'from-emerald-400 via-green-500 to-lime-600', lip: 'shadow-[0_6px_0_#15803d,0_12px_20px_rgba(34,197,94,0.28)]' },
  maintenance: { bg: 'from-amber-400 via-orange-500 to-red-500', lip: 'shadow-[0_6px_0_#b45309,0_12px_20px_rgba(245,158,11,0.28)]' },
};

function RenderSculptedSvg({ name, uid }) {
  switch (name) {
    case 'home':
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <defs>
            <linearGradient id={`${uid}-roof`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ff9a8b" />
              <stop offset="100%" stopColor="#ff5e62" />
            </linearGradient>
            <linearGradient id={`${uid}-wall`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#dbeafe" />
            </linearGradient>
          </defs>
          <rect x="14" y="28" width="36" height="24" rx="7" fill={`url(#${uid}-wall)`} />
          <path d="M9 31 L32 11 L55 31" stroke={`url(#${uid}-roof)`} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <rect x="27" y="37" width="10" height="15" rx="4" fill="#fbbf24" />
          <circle cx="32" cy="24" r="4" fill="#fde047" />
        </svg>
      );
    case 'map':
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <defs>
            <radialGradient id={`${uid}-pin`} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#fff7ed" />
              <stop offset="35%" stopColor="#fb7185" />
              <stop offset="100%" stopColor="#e11d48" />
            </radialGradient>
          </defs>
          <path d="M10 44 L24 38 L40 45 L54 39 L54 53 L40 58 L24 52 L10 57 Z" fill="#fef3c7" opacity="0.95" />
          <path d="M32 10 C22 10 16 17 16 26 C16 37 32 50 32 50 C32 50 48 37 48 26 C48 17 42 10 32 10 Z" fill={`url(#${uid}-pin)`} />
          <circle cx="32" cy="25" r="7" fill="#ffffff" />
          <circle cx="30" cy="23" r="2.2" fill="#ffe4e6" />
        </svg>
      );
    case 'chores':
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <defs>
            <radialGradient id={`${uid}-star`} cx="35%" cy="25%" r="75%">
              <stop offset="0%" stopColor="#fef9c3" />
              <stop offset="50%" stopColor="#fde047" />
              <stop offset="100%" stopColor="#f59e0b" />
            </radialGradient>
          </defs>
          <rect x="13" y="12" width="38" height="42" rx="10" fill="#ffffff" />
          <rect x="23" y="8" width="18" height="8" rx="4" fill="#fb923c" />
          <path d="M22 33 L29 40 L43 24" stroke="#10b981" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <path d="M47 11 L49 16 L54 17 L50 21 L51 26 L47 23 L43 26 L44 21 L40 17 L45 16 Z" fill={`url(#${uid}-star)`} />
        </svg>
      );
    case 'wallet':
      // A folded leather wallet with a bill peeking out and a snap clasp.
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <defs>
            <linearGradient id={`${uid}-leather`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#c08457" />
              <stop offset="100%" stopColor="#7c4a26" />
            </linearGradient>
            <linearGradient id={`${uid}-flap`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a86b3c" />
              <stop offset="100%" stopColor="#6b3d1e" />
            </linearGradient>
          </defs>
          <rect x="16" y="12" width="30" height="16" rx="3" fill="#86efac" transform="rotate(-8 31 20)" />
          <circle cx="31" cy="19" r="4" fill="#22c55e" transform="rotate(-8 31 20)" />
          <rect x="8" y="20" width="48" height="34" rx="9" fill={`url(#${uid}-leather)`} />
          <path d="M12 26 H52" stroke="#e7c9a9" strokeWidth="1.6" strokeDasharray="3 3" opacity="0.7" />
          <rect x="34" y="31" width="24" height="16" rx="7" fill={`url(#${uid}-flap)`} />
          <circle cx="45" cy="39" r="4" fill="#fde047" stroke="#b45309" strokeWidth="1.5" />
        </svg>
      );
    case 'bank':
      // A small bank building with columns and a gold coin.
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <defs>
            <radialGradient id={`${uid}-coin`} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#fef9c3" />
              <stop offset="55%" stopColor="#fde047" />
              <stop offset="100%" stopColor="#d97706" />
            </radialGradient>
          </defs>
          <path d="M8 24 L32 10 L56 24 Z" fill="#ffffff" />
          <rect x="10" y="24" width="44" height="5" rx="2" fill="#e2e8f0" />
          <rect x="14" y="30" width="6" height="18" rx="2" fill="#ffffff" />
          <rect x="26" y="30" width="6" height="18" rx="2" fill="#ffffff" />
          <rect x="38" y="30" width="6" height="18" rx="2" fill="#ffffff" />
          <rect x="8" y="48" width="40" height="6" rx="2" fill="#ffffff" />
          <circle cx="48" cy="44" r="10" fill={`url(#${uid}-coin)`} stroke="#b45309" strokeWidth="1.5" />
          <text x="48" y="48.5" textAnchor="middle" fontSize="12" fontWeight="900" fill="#92400e">$</text>
        </svg>
      );
    case 'chat':
      // Two speech bubbles: a family conversation.
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <path d="M8 14 Q8 8 14 8 H38 Q44 8 44 14 V30 Q44 36 38 36 H22 L13 43 V36 Q8 36 8 30 Z" fill="#ffffff" />
          <circle cx="18" cy="22" r="2.6" fill="#f43f5e" />
          <circle cx="26" cy="22" r="2.6" fill="#f43f5e" />
          <circle cx="34" cy="22" r="2.6" fill="#f43f5e" />
          <path d="M26 32 Q26 27 31 27 H51 Q56 27 56 32 V45 Q56 50 51 50 H50 V57 L42 50 H31 Q26 50 26 45 Z" fill="#fde68a" />
          <path d="M34 38 H48 M34 43 H44" stroke="#b45309" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );
    case 'family':
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <circle cx="23" cy="24" r="8" fill="#fef08a" />
          <circle cx="41" cy="24" r="8" fill="#bfdbfe" />
          <path d="M11 49 C11 39 17 35 23 35 C29 35 35 39 35 49" fill="#ffffff" />
          <path d="M29 49 C29 39 35 35 41 35 C47 35 53 39 53 49" fill="#e0f2fe" />
          <path d="M32 39 C32 39 25 34 25 29 C25 26.5 27 25 29 25 C30.5 25 31.5 26 32 27 C32.5 26 33.5 25 35 25 C37 25 39 26.5 39 29 C39 34 32 39 32 39 Z" fill="#fb7185" />
        </svg>
      );
    case 'more':
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <rect x="13" y="13" width="16" height="16" rx="5" fill="#ffffff" />
          <rect x="35" y="13" width="16" height="16" rx="5" fill="#fde047" />
          <rect x="13" y="35" width="16" height="16" rx="5" fill="#fb7185" />
          <circle cx="43" cy="43" r="8" fill="#a7f3d0" />
        </svg>
      );
    case 'pets':
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <ellipse cx="32" cy="40" rx="13" ry="11" fill="#ffffff" />
          <circle cx="17" cy="25" r="5" fill="#fef3c7" />
          <circle cx="27" cy="18" r="5" fill="#ffffff" />
          <circle cx="38" cy="18" r="5" fill="#ffffff" />
          <circle cx="47" cy="25" r="5" fill="#fef3c7" />
          <path d="M32 45 C32 45 27 41 27 38 C27 36.2 28.5 35 30 35 C31 35 31.6 35.6 32 36.4 C32.4 35.6 33 35 34 35 C35.5 35 37 36.2 37 38 C37 41 32 45 32 45 Z" fill="#fb7185" />
        </svg>
      );
    case 'health':
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <path d="M32 52 C32 52 12 39 12 24 C12 17 17.5 12 24 12 C27.8 12 30.6 14 32 16.5 C33.4 14 36.2 12 40 12 C46.5 12 52 17 52 24 C52 39 32 52 32 52 Z" fill="#ffffff" />
          <rect x="29" y="21" width="6" height="16" rx="2.5" fill="#10b981" />
          <rect x="24" y="26" width="16" height="6" rx="2.5" fill="#10b981" />
        </svg>
      );
    case 'assistant':
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <rect x="14" y="18" width="36" height="28" rx="11" fill="#ffffff" />
          <rect x="20" y="25" width="24" height="14" rx="6" fill="#1e293b" />
          <circle cx="27" cy="32" r="3" fill="#38bdf8" />
          <circle cx="37" cy="32" r="3" fill="#38bdf8" />
          <circle cx="32" cy="11" r="4" fill="#fde047" />
          <rect x="30.5" y="13" width="3" height="6" fill="#e0f2fe" />
        </svg>
      );
    case 'timeline':
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <rect x="12" y="16" width="40" height="32" rx="9" fill="#ffffff" />
          <circle cx="25" cy="28" r="4" fill="#fbbf24" />
          <path d="M16 42 L26 32 L34 39 L42 29 L48 42 Z" fill="#f43f5e" opacity="0.85" />
        </svg>
      );
    case 'sports':
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <circle cx="32" cy="32" r="20" fill="#ffffff" />
          <polygon points="32,20 40,26 37,36 27,36 24,26" fill="#1e293b" />
          <path d="M32 12 L32 20 M40 26 L50 22 M37 36 L44 47 M27 36 L20 47 M24 26 L14 22" stroke="#1e293b" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
    case 'maintenance':
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <path d="M22 14 C16 14 12 18 12 24 C12 29 15 33 20 34 L36 50 C38 52 42 52 44 50 L50 44 C52 42 52 38 50 36 L34 20 C33 15 28 14 22 14 Z" fill="#ffffff" />
          <circle cx="43" cy="43" r="3" fill="#f59e0b" />
        </svg>
      );
    case 'constitution':
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <rect x="16" y="13" width="32" height="38" rx="7" fill="#ffffff" />
          <rect x="22" y="21" width="20" height="4" rx="2" fill="#8b5cf6" />
          <rect x="22" y="29" width="16" height="4" rx="2" fill="#c4b5fd" />
          <circle cx="43" cy="43" r="7" fill="#fbbf24" />
          <path d="M40 43 L42.5 45.5 L46.5 40.5" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </svg>
      );
    case 'court':
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <rect x="28" y="22" width="8" height="28" rx="4" fill="#fde68a" />
          <rect x="16" y="14" width="32" height="14" rx="6" fill="#ffffff" />
          <rect x="16" y="45" width="32" height="7" rx="3.5" fill="#ffffff" />
        </svg>
      );
    case 'creator':
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <path d="M16 48 L40 24 L46 30 L22 54 Z" fill="#ffffff" />
          <path d="M43 12 L45.5 18.5 L52 21 L45.5 23.5 L43 30 L40.5 23.5 L34 21 L40.5 18.5 Z" fill="#fde047" />
          <circle cx="24" cy="20" r="3.5" fill="#fbcfe8" />
        </svg>
      );
    case 'governance':
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <rect x="29" y="14" width="6" height="34" rx="3" fill="#ffffff" />
          <rect x="16" y="20" width="32" height="5" rx="2.5" fill="#fde047" />
          <path d="M14 34 L26 34 L20 42 Z" fill="#ffffff" />
          <path d="M38 34 L50 34 L44 42 Z" fill="#ffffff" />
          <rect x="22" y="46" width="20" height="6" rx="3" fill="#ffffff" />
        </svg>
      );
    case 'transparency':
      return (
        <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_4px_rgba(0,0,0,0.22)]">
          <path d="M10 32 C16 20 24 16 32 16 C40 16 48 20 54 32 C48 44 40 48 32 48 C24 48 16 44 10 32 Z" fill="#ffffff" />
          <circle cx="32" cy="32" r="9" fill="#38bdf8" />
          <circle cx="32" cy="32" r="4.5" fill="#0f172a" />
          <circle cx="29.5" cy="29.5" r="2" fill="#ffffff" />
        </svg>
      );
    default:
      return null;
  }
}

export default function Icon3D({
  name = 'more',
  fallbackIcon = 'apps',
  sizeClass = 'size-14',
  animate = false,
  className = '',
}) {
  const uid = useId().replace(/:/g, '');
  const theme = ICON_THEMES[name] ?? ICON_THEMES.more;
  const hasCustomSvg = ['home', 'map', 'chores', 'wallet', 'bank', 'chat', 'family', 'more', 'pets', 'health', 'assistant', 'timeline', 'sports', 'maintenance', 'constitution', 'court', 'creator', 'governance', 'transparency'].includes(name);

  return (
    <div
      className={`${sizeClass} relative rounded-2xl bg-gradient-to-br ${theme.bg} ${theme.lip} flex items-center justify-center shrink-0 pixar-icon-box overflow-hidden ${animate ? 'animate-pixar-float' : ''} ${className}`}
    >
      {/* Top glossy Pixar specular reflection */}
      <div className="pointer-events-none absolute inset-x-1.5 top-1 h-1/3 rounded-t-xl bg-gradient-to-b from-white/55 to-transparent" />
      <div className="relative z-10 flex items-center justify-center">
        {hasCustomSvg ? (
          <RenderSculptedSvg name={name} uid={uid} />
        ) : (
          <span className="material-symbols-outlined text-3xl text-white filled-icon drop-shadow-[0_3px_4px_rgba(0,0,0,0.22)]">
            {fallbackIcon}
          </span>
        )}
      </div>
    </div>
  );
}
