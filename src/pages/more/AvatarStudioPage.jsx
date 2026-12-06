import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Avatar3D from '../../components/Avatar3D';
import BackHeader from '../../components/BackHeader';
import Toast from '../../components/Toast';
import { paths } from '../../config/paths';
import useAuth from '../../context/useAuth';
import useToast from '../../hooks/useToast';
import {
  AVATAR_ACCESSORIES,
  AVATAR_BACKDROPS,
  AVATAR_EYES,
  AVATAR_HAIR_COLORS,
  AVATAR_HAIRSTYLES,
  AVATAR_OUTFITS,
  AVATAR_SKINS,
  parseAvatarUrl,
  seededAvatarRecipe,
  serializeAvatarRecipe,
} from '../../lib/avatar';

export default function AvatarStudioPage() {
  const navigate = useNavigate();
  const { currentUser, saveAvatar } = useAuth();
  const [toast, showToast] = useToast();
  const [recipe, setRecipe] = useState(() =>
    parseAvatarUrl(currentUser?.avatar, currentUser?.id || currentUser?.name || 'family')
  );
  const [isSaving, setIsSaving] = useState(false);

  const handleRandomize = () => {
    const randomSeed = `${Date.now()}-${Math.random()}`;
    const base = seededAvatarRecipe(randomSeed);
    const acc = AVATAR_ACCESSORIES[Math.floor(Math.random() * AVATAR_ACCESSORIES.length)].id;
    setRecipe({ ...base, accessory: acc });
  };

  const handleSave = async () => {
    setIsSaving(true);
    const result = await saveAvatar(serializeAvatarRecipe(recipe));
    setIsSaving(false);
    if (result.ok) {
      showToast('Avatar saved! It now appears across your family hub & map.');
    } else {
      showToast(result.message ?? 'Could not save avatar.');
    }
  };

  return (
    <div className="min-h-screen bg-[#fffbf5] pb-24">
      <Toast message={toast} />
      <BackHeader title="Avatar Studio" backTo={paths.more} />

      <div className="max-w-3xl mx-auto px-4 pt-5 space-y-6">
        {/* 3D Live Preview Card */}
        <section
          className="rounded-3xl p-6 text-white pixar-card-3d animate-pixar-pop flex flex-col sm:flex-row items-center gap-6"
          style={{ background: 'linear-gradient(135deg, #ec4899 0%, #8b5cf6 52%, #3b82f6 100%)' }}
        >
          <Avatar3D
            recipe={recipe}
            name={currentUser?.name || 'You'}
            sizeClass="size-32"
            animate
            className="ring-4 ring-white/50"
          />
          <div className="flex-1 text-center sm:text-left space-y-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/25 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider">
              3D Character Studio
            </span>
            <h1 className="text-2xl sm:text-3xl font-black">{currentUser?.name || 'Your'}&apos;s Avatar</h1>
            <p className="text-sm font-semibold text-white/85">
              Customize your character so everyone can spot you on the Family Map, Home HQ, and Chores!
            </p>
            <div className="flex flex-wrap justify-center sm:justify-start gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleRandomize}
                className="rounded-2xl bg-white/20 hover:bg-white/30 px-4 py-2.5 text-xs font-extrabold flex items-center gap-1.5 transition-colors"
              >
                <span className="material-symbols-outlined text-base">casino</span>
                Surprise Me
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSave}
                className="rounded-2xl bg-white text-violet-700 hover:bg-amber-50 px-5 py-2.5 text-xs font-black shadow-md disabled:opacity-60 flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-base filled-icon">check_circle</span>
                {isSaving ? 'Saving…' : 'Save My Avatar'}
              </button>
              <button
                type="button"
                onClick={() => navigate(paths.moreMap)}
                className="rounded-2xl bg-emerald-400 text-emerald-950 hover:bg-emerald-300 px-4 py-2.5 text-xs font-black flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-base filled-icon">location_on</span>
                View on Map
              </button>
            </div>
          </div>
        </section>

        {/* Customization Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Backdrop */}
          <section className="playful-card p-4 space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-widest text-slate-400">Backdrop</h2>
            <div className="flex flex-wrap gap-2.5">
              {AVATAR_BACKDROPS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setRecipe((r) => ({ ...r, bg: b.id }))}
                  className={`size-10 rounded-full border-2 transition-transform ${
                    recipe.bg === b.id ? 'border-slate-900 scale-110 ring-2 ring-primary/30' : 'border-white shadow-sm'
                  }`}
                  style={{ background: `linear-gradient(135deg, ${b.from}, ${b.to})` }}
                  title={b.label}
                />
              ))}
            </div>
          </section>

          {/* Skin Tone */}
          <section className="playful-card p-4 space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-widest text-slate-400">Skin Tone</h2>
            <div className="flex flex-wrap gap-2.5">
              {AVATAR_SKINS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setRecipe((r) => ({ ...r, skin: s.id }))}
                  className={`size-10 rounded-full border-2 transition-transform ${
                    recipe.skin === s.id ? 'border-slate-900 scale-110 ring-2 ring-primary/30' : 'border-white shadow-sm'
                  }`}
                  style={{ backgroundColor: s.color }}
                  title={s.label}
                />
              ))}
            </div>
          </section>

          {/* Hairstyle */}
          <section className="playful-card p-4 space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-widest text-slate-400">Hairstyle</h2>
            <div className="flex flex-wrap gap-2">
              {AVATAR_HAIRSTYLES.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => setRecipe((r) => ({ ...r, hair: h.id }))}
                  className={`px-3 py-2 rounded-xl text-xs font-extrabold border-2 transition-all ${
                    recipe.hair === h.id ? 'bg-primary text-white border-primary' : 'bg-slate-50 text-slate-700 border-slate-100 hover:border-slate-300'
                  }`}
                >
                  {h.label}
                </button>
              ))}
            </div>
          </section>

          {/* Hair Color */}
          <section className="playful-card p-4 space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-widest text-slate-400">Hair Color</h2>
            <div className="flex flex-wrap gap-2.5">
              {AVATAR_HAIR_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setRecipe((r) => ({ ...r, hairColor: c.id }))}
                  className={`size-10 rounded-full border-2 transition-transform ${
                    recipe.hairColor === c.id ? 'border-slate-900 scale-110 ring-2 ring-primary/30' : 'border-white shadow-sm'
                  }`}
                  style={{ backgroundColor: c.color }}
                  title={c.label}
                />
              ))}
            </div>
          </section>

          {/* Expression */}
          <section className="playful-card p-4 space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-widest text-slate-400">Expression</h2>
            <div className="flex flex-wrap gap-2">
              {AVATAR_EYES.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => setRecipe((r) => ({ ...r, eyes: e.id }))}
                  className={`px-3 py-2 rounded-xl text-xs font-extrabold border-2 transition-all ${
                    recipe.eyes === e.id ? 'bg-primary text-white border-primary' : 'bg-slate-50 text-slate-700 border-slate-100 hover:border-slate-300'
                  }`}
                >
                  {e.label}
                </button>
              ))}
            </div>
          </section>

          {/* Outfit & Accessories */}
          <section className="playful-card p-4 space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-widest text-slate-400">Outfit &amp; Gear</h2>
            <div className="flex flex-wrap gap-2.5 mb-3">
              {AVATAR_OUTFITS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setRecipe((r) => ({ ...r, outfit: o.id }))}
                  className={`size-9 rounded-xl border-2 transition-transform ${
                    recipe.outfit === o.id ? 'border-slate-900 scale-110' : 'border-white shadow-sm'
                  }`}
                  style={{ backgroundColor: o.color }}
                  title={o.label}
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {AVATAR_ACCESSORIES.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setRecipe((r) => ({ ...r, accessory: a.id }))}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 transition-all ${
                    recipe.accessory === a.id ? 'bg-violet-600 text-white border-violet-600' : 'bg-slate-50 text-slate-700 border-slate-100 hover:border-slate-300'
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
