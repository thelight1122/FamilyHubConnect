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
const WEB_URL = 'https://familyhub-connect.online';

// Open the public website in the system browser (never an in-app webview).
// Destination is the neutral home page — NOT a pricing/checkout/portal page —
// so this stays within Google Play's consumption-only allowance.
function openWebsite() {
  window.open(WEB_URL, '_blank', 'noopener,noreferrer');
}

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

          {/* Consumption-only: inside the Android app we show NO purchase flow,
              checkout link, or billing portal (Google Play policy). We offer only
              in-app account management and a neutral link to the public website.
              Billing (subscribe / cancel / update payment) lives on the web, in a
              browser, and is never reachable from here. In a browser the real
              checkout will live here once the Stripe endpoint is live. */}
          {native ? (
            <div className="playful-card p-4 space-y-3">
              <button
                onClick={() => navigate(paths.moreFamily)}
                className="w-full flex items-center gap-3 rounded-xl bg-violet-600 px-4 py-3 text-left text-white hover:bg-violet-700 transition-colors"
              >
                <span className="material-symbols-outlined">manage_accounts</span>
                <span className="flex-1 text-sm font-bold">Manage My Account</span>
                <span className="material-symbols-outlined text-white/70">chevron_right</span>
              </button>
              <button
                onClick={openWebsite}
                className="w-full flex items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-left text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <span className="material-symbols-outlined text-slate-400">public</span>
                <span className="flex-1 text-sm font-bold">Family Hub Connect Website</span>
                <span className="material-symbols-outlined text-slate-300">open_in_new</span>
              </button>
              <p className="text-[11px] font-medium text-slate-400 px-1">
                Subscriptions are managed on the web at <span className="font-bold text-slate-500">{WEB_HOME}</span>.
              </p>
            </div>
          ) : (
            !entitlement?.entitled && (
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
