import { useNavigate } from 'react-router-dom';
import Avatar3D from '../../components/Avatar3D';
import Icon3D from '../../components/Icon3D';
import SectionArtwork from '../../components/SectionArtwork';
import { paths } from '../../config/routes';
import useAuth from '../../context/useAuth';
import useFamilyCore from '../../hooks/useFamilyCore';
import useFamilyLocations from '../../hooks/useFamilyLocations';

export default function AdultDashboard() {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { family, members, chores, rewards } = useFamilyCore();
  const { locations } = useFamilyLocations();

  const completedChores = chores.filter((c) => c.completed_at).length;
  const openChores = chores.length - completedChores;

  const quickModules = [
    {
      title: 'Family Map',
      subtitle: locations.length > 0 ? `${locations.length} active pin${locations.length === 1 ? '' : 's'}` : 'Share & check in',
      icon3d: 'map',
      bg: 'bg-emerald-50/80 border-emerald-200',
      text: 'text-emerald-950',
      route: paths.moreMap,
    },
    {
      title: 'Chores & Perks',
      subtitle: chores.length > 0 ? `${openChores} left · ${completedChores} done` : 'Add family chores',
      icon3d: 'chores',
      bg: 'bg-amber-50/80 border-amber-200',
      text: 'text-amber-950',
      route: paths.chores,
    },
    {
      title: 'Family & Invites',
      subtitle: `${members.length} member${members.length === 1 ? '' : 's'}`,
      icon3d: 'family',
      bg: 'bg-rose-50/80 border-rose-200',
      text: 'text-rose-950',
      route: paths.moreFamily,
    },
    {
      title: 'Allowance Wallet',
      subtitle: `${rewards.length} perk${rewards.length === 1 ? '' : 's'} active`,
      icon3d: 'wallet',
      bg: 'bg-violet-50/80 border-violet-200',
      text: 'text-violet-950',
      route: paths.finance,
    },
  ];

  return (
    <div className="px-4 sm:px-6 pt-6 pb-8 space-y-6">
      {/* 3D Pixar Storybook Hero Card */}
      <section
        className="rounded-3xl bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-600 p-5 sm:p-6 text-white pixar-card-3d animate-pixar-pop"
        style={{ background: 'linear-gradient(135deg, #0284c7 0%, #2563eb 52%, #4f46e5 100%)' }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
          <div className="sm:col-span-7 space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/25 backdrop-blur-sm px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-white">
              <span className="material-symbols-outlined text-sm filled-icon">wb_sunny</span>
              Family HQ
            </span>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight text-white drop-shadow-sm">
              Welcome home, {currentUser?.name || 'Parent'}!
            </h1>
            <p className="text-sky-100 text-sm font-bold">
              {family ? `${family.name} Family · ${members.length} member${members.length === 1 ? '' : 's'}` : 'Ready to set up your family hub.'}
            </p>

            <div className="flex items-center gap-2 pt-1">
              {members.map((m) => (
                <button
                  key={m.user_id}
                  type="button"
                  onClick={() => navigate(m.user_id === currentUser?.id ? paths.moreAvatar : paths.moreFamily)}
                  className="hover-pixar-wiggle transition-transform"
                  title={m.user_id === currentUser?.id ? 'Customize your avatar' : m.display_name}
                >
                  <Avatar3D
                    avatarUrl={m.user_id === currentUser?.id ? (currentUser?.avatar || m.avatar_url) : m.avatar_url}
                    seed={m.user_id}
                    name={m.display_name}
                    sizeClass="size-11"
                  />
                </button>
              ))}
              <button
                type="button"
                onClick={() => navigate(paths.moreFamily)}
                className="size-11 rounded-full bg-white/25 hover:bg-white/35 border-2 border-white/60 flex items-center justify-center transition-all hover:scale-105"
                title="Invite family"
              >
                <span className="material-symbols-outlined text-xl">person_add</span>
              </button>
            </div>
          </div>

          <div className="sm:col-span-5">
            <SectionArtwork asset="family-planning" eager className="animate-pixar-float" />
          </div>
        </div>
      </section>

      {/* 3D Claymorphic Quick Modules */}
      <section>
        <h2 className="text-xs font-extrabold uppercase tracking-widest text-slate-400 mb-3 px-1">
          Your Family Modules
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {quickModules.map((mod, idx) => (
            <button
              key={mod.route}
              type="button"
              onClick={() => navigate(mod.route)}
              style={{ animationDelay: `${idx * 60}ms` }}
              className={`group rounded-3xl border-2 ${mod.bg} p-4 text-left flex items-center gap-4 pixar-card-3d animate-pixar-pop`}
            >
              <Icon3D name={mod.icon3d} sizeClass="size-14" />
              <div className="min-w-0 flex-1">
                <p className={`text-base font-black ${mod.text}`}>{mod.title}</p>
                <p className="text-xs font-bold text-slate-500 mt-0.5">{mod.subtitle}</p>
              </div>
              <span className="material-symbols-outlined text-slate-400 group-hover:translate-x-1 transition-transform">
                chevron_right
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Today's Chores Snapshot */}
      <section className="playful-card p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <Icon3D name="chores" sizeClass="size-10" />
            <h2 className="text-base font-black text-slate-800">Today&apos;s Chores</h2>
          </div>
          <button
            type="button"
            onClick={() => navigate(paths.chores)}
            className="text-xs font-extrabold text-primary hover:underline"
          >
            Manage all
          </button>
        </div>

        {chores.length === 0 ? (
          <div className="rounded-2xl bg-amber-50/70 border border-amber-100 p-4 text-center">
            <p className="text-sm font-bold text-slate-700">No chores yet</p>
            <p className="text-xs text-slate-500 mt-1">Head to Chores to add your family&apos;s first task.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {chores.slice(0, 4).map((chore) => (
              <div
                key={chore.id}
                className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className={`material-symbols-outlined text-xl ${chore.completed_at ? 'text-emerald-500 filled-icon' : 'text-slate-300'}`}>
                    {chore.completed_at ? 'check_circle' : 'radio_button_unchecked'}
                  </span>
                  <span className={`text-sm font-bold truncate ${chore.completed_at ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                    {chore.title}
                  </span>
                </div>
                <span className="rounded-full bg-amber-100 text-amber-700 text-xs font-extrabold px-2.5 py-1 shrink-0">
                  +{chore.points} pts
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
