import { useLocation, useNavigate } from 'react-router-dom';
import { paths } from '../config/paths';
import Icon3D from './Icon3D';

export default function BottomNav({ tabs }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 left-0 right-0 z-50 bg-white/95 backdrop-blur-xl border-t-2 border-amber-100 px-3 pt-2 pb-3 shadow-lifted"
    >
      <div className="max-w-xl mx-auto grid gap-1" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map((tab) => {
          const active = pathname === tab.match || (tab.match === paths.more && pathname.startsWith('/more/') && pathname !== paths.moreMap);
          return (
            <button
              key={tab.path}
              type="button"
              onClick={() => navigate(tab.path)}
              className={`group flex flex-col items-center justify-center py-1.5 px-1 rounded-2xl transition-all duration-200 ${
                active
                  ? `${tab.soft ?? 'bg-blue-50'} ${tab.text ?? 'text-primary'} -translate-y-1`
                  : 'text-slate-400 hover:text-slate-700'
              }`}
            >
              <Icon3D
                name={tab.icon3d ?? 'more'}
                fallbackIcon={tab.icon}
                sizeClass={tabs.length > 5 ? 'size-7' : 'size-9'}
                className={active ? 'scale-105' : 'opacity-80'}
              />
              <span className="text-[10px] sm:text-[11px] font-extrabold mt-1 tracking-tight truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
