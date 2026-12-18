import { useNavigate } from 'react-router-dom';
import Icon3D from '../../components/Icon3D';
import useAuth from '../../context/useAuth';
import { accountItems, moreFeatures } from '../../data/selectors';
import useFamilyCore from '../../hooks/useFamilyCore';
import { paths } from '../../config/routes';
import useToast from '../../hooks/useToast';
import Toast from '../../components/Toast';

export default function MorePage() {
  const navigate = useNavigate();
  const { logout, role, childMode } = useAuth();
  // Adult-only tools stay off a child's grid instead of bouncing them home.
  const features = moreFeatures.filter((f) => !f.adultOnly || role === 'adult');
  const visibleAccountItems = accountItems.filter((item) => !item.adultOnly || role === 'adult');
  const { family, members } = useFamilyCore();
  const [toast, showToast] = useToast();

  const handleLogout = async () => {
    const result = await logout();
    if (result?.ok) navigate(paths.login);
    else showToast(result?.message || 'Could not sign out. Please try again.');
  };

  const handleAccountAction = (item) => {
    if (item.route) {
      navigate(item.route);
      return;
    }

    showToast(item.feedback);
  };

  return (
    <div className="px-4 sm:px-6 pt-6 pb-8 space-y-6">
      <Toast message={toast} />
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">More Tools</h1>
          <p className="text-xs font-bold text-slate-400 mt-0.5">Everything for your family in one place</p>
        </div>
      </div>

      {/* Live Family Card */}
      <div className="playful-card p-5 bg-gradient-to-r from-sky-50 via-white to-violet-50 border-sky-100">
        <div className="flex items-center gap-4">
          <Icon3D name="family" sizeClass="size-14" />
          <div className="flex-1 min-w-0">
            <p className="font-black text-slate-900 text-base truncate">{family?.name ?? 'Your family'}</p>
            <p className="text-xs font-bold text-slate-500 mt-0.5">{members.length} member{members.length === 1 ? '' : 's'}</p>
          </div>
          <button
            onClick={() => navigate(paths.moreFamily)}
            className="bg-primary hover:bg-primary-dark text-white text-xs font-extrabold px-4 py-2.5 rounded-xl pixar-btn"
          >
            View Family
          </button>
        </div>
      </div>

      <div>
        <h2 className="text-xs font-extrabold text-slate-400 uppercase tracking-widest mb-3 px-1">Family Tools</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          {features.map((feature, idx) => (
            <button
              key={feature.route}
              onClick={() => navigate(feature.route)}
              style={{ animationDelay: `${idx * 35}ms` }}
              className="group playful-card pixar-card-3d p-4 flex flex-col items-start gap-3 text-left animate-pixar-pop"
            >
              <Icon3D name={feature.icon3d ?? 'more'} fallbackIcon={feature.icon} sizeClass="size-12" />
              <p className="text-sm font-extrabold text-slate-800 leading-tight">{feature.label}</p>
            </button>
          ))}
        </div>
      </div>

      {role === 'adult' && (
        <div>
          <h2 className="text-xs font-extrabold text-slate-400 uppercase tracking-widest mb-3 px-1">Help shape Family Hub</h2>
          <a
            href="mailto:Features@familyhub-connect.online?subject=Family%20Hub%20feature%20idea&body=Here%27s%20a%20feature%20I%27d%20love%20to%20see%20in%20Family%20Hub%3A%0A%0A"
            className="playful-card p-5 bg-gradient-to-r from-violet-50 to-sky-50 border-violet-100 flex items-center gap-4 hover:shadow-md transition-all"
          >
            <span className="material-symbols-outlined text-3xl text-violet-500">lightbulb</span>
            <div className="flex-1 min-w-0">
              <p className="font-black text-slate-900 text-base">Have a feature idea?</p>
              <p className="text-xs font-bold text-slate-500 mt-0.5">
                Tell us what you&apos;d love to see in Family Hub — tap to email us.
              </p>
            </div>
            <span className="material-symbols-outlined text-slate-300">chevron_right</span>
          </a>
        </div>
      )}

      <div>
        <h2 className="text-xs font-extrabold text-slate-400 uppercase tracking-widest mb-3 px-1">Account</h2>
        <div className="playful-card overflow-hidden">
            {visibleAccountItems.map((item, idx) => (
              <button
                key={item.label}
                onClick={() => handleAccountAction(item)}
                className={`w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-[#f6f7f8] transition-all ${idx < visibleAccountItems.length - 1 ? 'border-b border-slate-100' : ''}`}
              >
                <span className="material-symbols-outlined text-slate-400 text-xl">{item.icon}</span>
                <span className="flex-1 text-sm font-medium text-slate-700">{item.label}</span>
                <span className="material-symbols-outlined text-slate-300 text-base">chevron_right</span>
              </button>
            ))}

            <div className="border-t border-slate-200 mx-4" />

            {!childMode && (
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-red-50 transition-all"
              >
                <span className="material-symbols-outlined text-red-400 text-xl">logout</span>
                <span className="flex-1 text-sm font-medium text-red-500">Sign Out</span>
              </button>
            )}
          </div>
        </div>
      </div>
  );
}
