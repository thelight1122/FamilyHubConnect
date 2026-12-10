import { useNavigate } from 'react-router-dom';
import useAuth from '../../context/useAuth';
import useBilling from '../../hooks/useBilling';
import { paths } from '../../config/routes';

// Consumption-only model: Family Hub Premium is sold on the WEB (Stripe). The app
// never runs an in-app purchase flow — it only shows the family's server-verified
// entitlement and points to the web to subscribe/manage. When running inside the
// Android shell we must show NO purchase UI at all (store policy); in a browser the
// web checkout lives here (wired once the Stripe endpoint is live).
const PREMIUM = {
  name: 'Family Hub Premium',
  blurb: 'The whole Family Hub experience for your entire family — one flat price, unlimited family members.',
  lines: ['$9.99 / month', '$99.99 / year (about 2 months free)', '7-day free trial'],
};

const WEB_HOME = 'familyhub-connect.online';

export default function SubscriptionPage() {
  const navigate = useNavigate();
  const { role } = useAuth();
  const { entitlement, loading, native } = useBilling();

  const isAdult = role === 'adult';

  const statusLabel = () => {
    if (loading) return { text: 'Checking your subscription…', tone: 'text-slate-500' };
    if (entitlement?.entitled) {
      return {
        text: entitlement.until ? `Active until ${entitlement.until}` : 'Active',
        tone: 'text-emerald-600',
      };
    }
    if (entitlement?.pending) return { text: 'Pending confirmation', tone: 'text-amber-600' };
    return { text: 'No active subscription', tone: 'text-slate-500' };
  };

  const status = statusLabel();

  return (
    <div className="px-4 sm:px-6 pt-6 pb-8 space-y-6">
      <div className="flex items-center gap-2">
        <button
          onClick={() => navigate(paths.more)}
          className="material-symbols-outlined text-slate-400 hover:text-slate-600"
          aria-label="Back to More"
        >
          arrow_back
        </button>
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">Subscription</h1>
          <p className="text-xs font-bold text-slate-400 mt-0.5">Manage your family's Family Hub plan</p>
        </div>
      </div>

      {/* Current status (server-verified entitlement) */}
      <div className="playful-card p-5 bg-gradient-to-r from-sky-50 via-white to-violet-50 border-sky-100">
        <div className="flex items-center gap-4">
          <span className="material-symbols-outlined text-3xl text-violet-500">workspace_premium</span>
          <div className="flex-1 min-w-0">
            <p className="font-black text-slate-900 text-base">Current plan</p>
            <p className={`text-sm font-bold mt-0.5 ${status.tone}`}>{status.text}</p>
          </div>
        </div>
      </div>

      {!isAdult && (
        <div className="playful-card p-4 border-slate-200">
          <p className="text-sm font-medium text-slate-600">Ask a parent or guardian to manage the family subscription.</p>
        </div>
      )}

      {isAdult && (
        <div className="space-y-4">
          {/* What Premium is (informational — not a purchase CTA) */}
          <div className="playful-card p-5">
            <p className="text-base font-black text-slate-900">{PREMIUM.name}</p>
            <p className="text-sm font-medium text-slate-500 mt-1">{PREMIUM.blurb}</p>
            <ul className="mt-3 space-y-1">
              {PREMIUM.lines.map((line, i) => (
                <li key={i} className={`text-sm font-bold ${i === 0 ? 'text-violet-600' : 'text-slate-500'}`}>
                  {line}
                </li>
              ))}
            </ul>
          </div>

          {/* How to subscribe. Consumption-only: inside the Android app we show no
              purchase flow and point to the web; in a browser, web checkout lives
              here (enabled once the Stripe endpoint is live). */}
          {!entitlement?.entitled && (
            native ? (
              <div className="playful-card p-4 border-sky-100 bg-sky-50/60">
                <p className="text-sm font-bold text-slate-700">Subscribe on the web</p>
                <p className="text-xs font-medium text-slate-500 mt-1">
                  Start or manage your family's subscription at <span className="font-bold text-slate-700">{WEB_HOME}</span> in any
                  web browser. Your subscription then unlocks Premium here automatically.
                </p>
              </div>
            ) : (
              <div className="playful-card p-4 border-amber-200 bg-amber-50">
                <p className="text-xs font-bold text-amber-700">
                  Online checkout is being set up — you'll be able to subscribe here shortly.
                </p>
              </div>
            )
          )}

          {/* Upcoming benefit teaser (ships on the same Stripe rail; informational). */}
          <div className="playful-card p-4 border-violet-100 bg-gradient-to-r from-violet-50 to-sky-50">
            <div className="flex items-start gap-3">
              <span className="material-symbols-outlined text-violet-500">credit_card</span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-extrabold text-slate-800">Reloadable cards &amp; family wallet</p>
                  <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-violet-700">Coming soon</span>
                </div>
                <p className="text-xs font-medium text-slate-500 mt-1">
                  Load allowances onto a card you control and manage family spending — coming to Family Hub.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
