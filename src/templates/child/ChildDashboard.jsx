import { useNavigate } from 'react-router-dom';
import Avatar3D from '../../components/Avatar3D';
import Icon3D from '../../components/Icon3D';
import SectionArtwork from '../../components/SectionArtwork';
import { paths } from '../../config/routes';
import useAuth from '../../context/useAuth';
import useFamilyCore from '../../hooks/useFamilyCore';

export default function ChildDashboard() {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { family, chores, rewards } = useFamilyCore();

  const completed = chores.filter((c) => c.completed_at);
  const totalPoints = completed.reduce((sum, c) => sum + (Number(c.points) || 0), 0);

  return (
    <div className="px-4 sm:px-6 pt-6 pb-8 space-y-6">
      {/* Playful 3D Kid Hero */}
      <section
        className="rounded-3xl bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 p-5 sm:p-6 text-white pixar-card-3d animate-pixar-pop"
        style={{ background: 'linear-gradient(135deg, #f59e0b 0%, #f97316 55%, #f43f5e 100%)' }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
          <div className="sm:col-span-7 space-y-3">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/25 px-3 py-1 text-xs font-extrabold uppercase tracking-wider">
              <span className="material-symbols-outlined text-sm filled-icon">stars</span>
              {family?.name ? `${family.name} Crew` : 'My Space'}
            </span>
            <h1 className="text-2xl sm:text-3xl font-black">
              Hey {currentUser?.name || 'Superstar'}!
            </h1>
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => navigate(paths.moreAvatar)}
                className="flex items-center gap-2 rounded-2xl bg-white/25 hover:bg-white/35 px-3 py-1.5 transition-colors"
              >
                <Avatar3D
                  avatarUrl={currentUser?.avatar}
                  seed={currentUser?.id || currentUser?.name || 'child'}
                  name={currentUser?.name || 'Me'}
                  sizeClass="size-9"
                />
                <span className="text-xs font-black">My Avatar</span>
              </button>
              <div className="inline-flex items-center gap-1.5 rounded-2xl bg-white/25 backdrop-blur-sm px-3.5 py-2">
                <span className="material-symbols-outlined text-xl filled-icon text-yellow-200 animate-pixar-float">star</span>
                <span className="text-xs font-black">{totalPoints} Stars</span>
              </div>
            </div>
          </div>
          <div className="sm:col-span-5">
            <SectionArtwork asset="shared-chores" eager className="animate-pixar-float" />
          </div>
        </div>
      </section>

      {/* Big 3D Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => navigate(paths.chores)}
          className="group rounded-3xl border-2 border-amber-200 bg-amber-50/80 p-4 text-left flex items-center gap-4 pixar-card-3d"
        >
          <Icon3D name="chores" sizeClass="size-14" />
          <div>
            <p className="text-base font-black text-amber-950">My Chores</p>
            <p className="text-xs font-bold text-slate-500 mt-0.5">
              {completed.length}/{chores.length} finished
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate(paths.moreMap)}
          className="group rounded-3xl border-2 border-emerald-200 bg-emerald-50/80 p-4 text-left flex items-center gap-4 pixar-card-3d"
        >
          <Icon3D name="map" sizeClass="size-14" />
          <div>
            <p className="text-base font-black text-emerald-950">Family Map</p>
            <p className="text-xs font-bold text-slate-500 mt-0.5">Check in with family</p>
          </div>
        </button>
      </div>

      {/* Rewards Preview */}
      <section className="playful-card p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <Icon3D name="wallet" sizeClass="size-10" />
            <h2 className="text-base font-black text-slate-800">Perks &amp; Allowance</h2>
          </div>
          <button type="button" onClick={() => navigate(paths.chores)} className="text-xs font-extrabold text-primary hover:underline">
            See all
          </button>
        </div>
        {rewards.length === 0 ? (
          <p className="text-xs font-semibold text-slate-400">No perks added yet — ask a parent to add some!</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {rewards.slice(0, 4).map((r) => (
              <div key={r.id} className="rounded-2xl bg-violet-50 border border-violet-100 px-4 py-3 flex items-center justify-between">
                <span className="text-sm font-bold text-violet-900 truncate">{r.title}</span>
                <span className="rounded-full bg-violet-200 text-violet-800 text-xs font-black px-2.5 py-0.5">
                  {r.points} ★
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
