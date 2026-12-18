import Toast from '../../components/Toast';
import useToast from '../../hooks/useToast';
import { Suspense, useEffect } from 'react';
import { useLocation, useNavigate, Outlet, Navigate } from 'react-router-dom';
import Avatar3D from '../../components/Avatar3D';
import BottomNav from '../../components/BottomNav';
import Icon3D from '../../components/Icon3D';
import PageLoading from '../../components/PageLoading';
import { adultNavTabs, childNavTabs, paths } from '../../config/routes';
import useAuth from '../../context/useAuth';
import FamilyAnnouncements from '../../components/FamilyAnnouncements';
import useAnnouncements from '../../hooks/useAnnouncements';
import useAutoLocationShare from '../../hooks/useAutoLocationShare';
import useFamilyCore from '../../hooks/useFamilyCore';

export default function MainLayout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { role, currentUser, logout, childMode } = useAuth();
  const [toast, showToast] = useToast();

  const currentTabs = role === 'adult' ? adultNavTabs : childNavTabs;
  const home = role === 'adult' ? paths.adultDashboard : paths.childDashboard;
  const onHome = pathname === home;
  const announcements = useAnnouncements(Boolean(currentUser));
  // A child's location is shared by the app itself when an adult has turned it on.
  const { membership } = useFamilyCore();
  useAutoLocationShare(role === 'child' && Boolean(membership?.location_sharing));
  // Consumption-only: no in-app purchase flow, so the Play Billing lifecycle
  // listener is not mounted. Subscriptions are sold on the web (Stripe); the app
  // only reflects server-verified entitlement. The Play code remains in the repo
  // (dormant) should a native-billing path ever be re-enabled regionally.
  // A child stays on Home until every announcement is confirmed.
  const mustConfirm = role === 'child' && announcements.unconfirmed.length > 0;
  const reloadAnnouncements = announcements.reload;
  useEffect(() => {
    if (onHome) void reloadAnnouncements();
  }, [onHome, reloadAnnouncements]);

  const handleLogout = async () => {
    const result = await logout();
    if (result?.ok) navigate(paths.login);
    else showToast(result?.message || 'Could not sign out. Please try again.');
  };

  return (
    <div className="min-h-dvh w-full bg-[#fffbf5] text-slate-800 flex flex-col md:flex-row font-display">
      <Toast message={toast} />
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-64 md:shrink-0 bg-white border-r-2 border-amber-100/80 p-5 justify-between sticky top-0 h-dvh">
        <div>
          <button
            type="button"
            onClick={() => navigate(role === 'adult' ? paths.adultDashboard : paths.childDashboard)}
            className="flex items-center gap-3 mb-8 text-left w-full group"
          >
            <Icon3D name="home" sizeClass="size-11" />
            <div>
              <p className="text-lg font-black tracking-tight text-slate-900 leading-none">Family Hub</p>
              <p className="text-[11px] font-bold text-amber-600 uppercase tracking-wider mt-1">Connect</p>
            </div>
          </button>

          <nav className="space-y-2.5" aria-label="Main navigation">
            {currentTabs.map((tab) => {
              const active = pathname === tab.match || (tab.match === paths.more && pathname.startsWith('/more/') && pathname !== paths.moreMap);
              return (
                <button
                  key={tab.path}
                  type="button"
                  onClick={() => navigate(tab.path)}
                  className={`group w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-2xl font-bold text-sm transition-all ${
                    active
                      ? `${tab.soft ?? 'bg-blue-50'} ${tab.text ?? 'text-primary'} shadow-sm scale-[1.02]`
                      : 'text-slate-600 hover:bg-amber-50/70 hover:text-slate-900'
                  }`}
                >
                  <Icon3D
                    name={tab.icon3d ?? 'more'}
                    fallbackIcon={tab.icon}
                    sizeClass="size-10"
                    className={active ? '' : 'opacity-85 group-hover:opacity-100'}
                  />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* User Footer Pill */}
        <div className="pt-4 border-t border-amber-100 space-y-2">
          <button
            type="button"
            onClick={() => navigate(paths.moreAvatar)}
            className="w-full flex items-center gap-3 px-2 py-1.5 rounded-2xl hover:bg-amber-50/70 text-left transition-colors"
            title="Customize your 3D avatar"
          >
            <Avatar3D
              avatarUrl={currentUser?.avatar}
              seed={currentUser?.id || currentUser?.name || 'me'}
              name={currentUser?.name || 'Family Member'}
              sizeClass="size-10"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-800 truncate">{currentUser?.name || 'Family Member'}</p>
              <p className="text-[11px] font-bold text-violet-600">Edit Avatar</p>
            </div>
          </button>
          {!childMode && (
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 transition-colors"
            >
              <span className="material-symbols-outlined text-base">logout</span>
              Sign Out
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <main
        key={pathname}
        className="flex-1 min-w-0 pb-28 md:pb-10"
        style={{ animation: 'page-fade-in 0.25s cubic-bezier(0.16, 1, 0.3, 1)' }}
      >
        <div className="w-full max-w-4xl mx-auto">
          {mustConfirm && !onHome && <Navigate to={home} replace />}
          {onHome && announcements.announcements.length > 0 && (
            <div className="px-4 sm:px-6 pt-6">
              <FamilyAnnouncements
                announcements={announcements.announcements}
                isAdult={role === 'adult'}
                onConfirm={announcements.confirm}
                onClear={announcements.clear}
              />
            </div>
          )}
          <Suspense fallback={<PageLoading />}>
            <Outlet />
          </Suspense>
        </div>
      </main>

      {/* Mobile Bottom Tab Bar */}
      <div className="md:hidden">
        <BottomNav tabs={currentTabs} />
      </div>
    </div>
  );
}
