import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import useAuth from '../../context/useAuth';
import useBilling from '../../hooks/useBilling';
import { webBillingView, webBillingErrorMessage } from '../../lib/billing';
import { paths } from '../../config/routes';

// Consumption-only model: Family Hub Premium is sold on the WEB (Stripe). The app
// never runs an in-app purchase flow — it only shows the family's server-verified
// entitlement and points to the web to subscribe/manage. When running inside the
// Android shell we show NO purchase UI at all (store policy); in a browser the web
// checkout and billing portal are wired here, against the server's Stripe endpoints.
const PREMIUM = {
  name: 'Family Hub Premium',
  blurb: 'The whole Family Hub experience for your entire family — one flat price, unlimited family members.',
  lines: ['$9.99 / month', '$99.99 / year (about 2 months free)', '7-day free trial — new families, monthly plan'],
};

const WEB_HOME = 'familyhub-connect.online';

export default function SubscriptionPage() {
  const navigate = useNavigate();
  const { role } = useAuth();
  const { entitlement, loading, native, busy, webCheckout, webPortal } = useBilling();
  const [actionError, setActionError] = useState('');
  // Bounded fallback: set when the portal reports no_subscription (an open checkout
  // that never became a subscription, or a non-Stripe grant). We then reveal the
  // subscribe options so the family can start/resume a checkout instead of dead-ending.
  const [resumeOffer, setResumeOffer] = useState(false);

  const isAdult = role === 'adult';

  // Run a checkout/portal action and, on success, navigate to the Stripe URL.
  // `portal` enables the no_subscription bounded fallback. A network/transport
  // rejection is caught so the user always sees a recoverable error, never a
  // silently re-enabled button.
  const runBillingAction = async (action, { portal = false } = {}) => {
    setActionError('');
    try {
      const result = await action();
      if (result.ok) {
        window.location.assign(result.url);
        return;
      }
      if (portal && result.reason === 'no_subscription') {
        setResumeOffer(true);
        return;
      }
      setActionError(webBillingErrorMessage(result.reason));
    } catch {
      setActionError(webBillingErrorMessage('network'));
    }
  };

  const statusLabel = () => {
    if (loading) return { text: 'Checking your subscription…', tone: 'text-slate-500' };
    if (entitlement?.entitled) {
      return {
        text: entitlement.until ? `Active until ${entitlement.until}` : 'Active',
        tone: 'text-emerald-600',
      };
    }
    if (entitlement?.pending) return { text: native ? 'Pending confirmation' : 'Checkout awaiting completion', tone: 'text-amber-600' };
    return { text: 'No active subscription', tone: 'text-slate-500' };
  };

  const status = statusLabel();
  // Which Stripe action to surface (pure, unit-tested). resumeOffer forces the
  // subscribe view after a portal no_subscription fallback.
  const view = webBillingView(entitlement);
  const showManage = view === 'manage' && !resumeOffer;
  const showPlayManaged = view === 'play_managed' && !resumeOffer;
  const showSubscribe = view === 'subscribe' || resumeOffer;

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
              in-app account management and a neutral, non-linked statement that
              billing lives on the web. The browser branch below is never reachable
              from the native shell. */}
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
              {/* Consumption-only: NO clickable link to the web (it can lead to a
                  purchasing path). The domain is shown as non-linked factual text
                  only — Google permits communicating this, not linking to it. */}
              <p className="text-[11px] font-medium text-slate-400 px-1">
                Subscriptions are managed on the web at <span className="font-bold text-slate-500">{WEB_HOME}</span>.
              </p>
            </div>
          ) : entitlement?.stripeEnabled ? (
            /* Browser: real Stripe checkout + billing portal, wired to the server. */
            <div className="playful-card p-4 space-y-3">
              {showManage && (
                <>
                  <button
                    onClick={() => runBillingAction(webPortal, { portal: true })}
                    disabled={busy}
                    className="w-full flex items-center gap-3 rounded-xl bg-violet-600 px-4 py-3 text-left text-white hover:bg-violet-700 transition-colors disabled:opacity-60"
                  >
                    <span className="material-symbols-outlined">settings</span>
                    <span className="flex-1 text-sm font-bold">{busy ? 'Opening…' : 'Manage subscription'}</span>
                    <span className="material-symbols-outlined text-white/70">open_in_new</span>
                  </button>
                  <p className="text-[11px] font-medium text-slate-400 px-1">
                    Update your payment method, change plan, or cancel on Stripe's secure billing page.
                  </p>
                </>
              )}
              {showPlayManaged && (
                <p className="text-sm font-medium text-slate-600 px-1">
                  Your subscription was purchased through Google Play. Manage or cancel it in the
                  Play Store subscriptions screen on your Android device.
                </p>
              )}
              {showSubscribe && (
                <>
                  {resumeOffer && (
                    <p className="text-xs font-bold text-amber-600 px-1">
                      We couldn't find a subscription to manage — you can start one below.
                    </p>
                  )}
                  <button
                    onClick={() => runBillingAction(() => webCheckout('monthly'))}
                    disabled={busy}
                    className="w-full flex items-center justify-between gap-3 rounded-xl bg-violet-600 px-4 py-3 text-left text-white hover:bg-violet-700 transition-colors disabled:opacity-60"
                  >
                    <span className="text-sm font-bold">Subscribe — $9.99 / month</span>
                    <span className="text-[11px] font-bold text-white/80">7-day free trial</span>
                  </button>
                  <button
                    onClick={() => runBillingAction(() => webCheckout('yearly'))}
                    disabled={busy}
                    className="w-full flex items-center justify-between gap-3 rounded-xl border border-violet-200 bg-white px-4 py-3 text-left text-violet-700 hover:bg-violet-50 transition-colors disabled:opacity-60"
                  >
                    <span className="text-sm font-bold">Subscribe — $99.99 / year</span>
                    <span className="text-[11px] font-bold text-violet-400">about 2 months free</span>
                  </button>
                  <p className="text-[11px] font-medium text-slate-400 px-1">
                    {busy ? 'Taking you to Stripe…' : "You'll be taken to Stripe's secure checkout to finish."}
                  </p>
                </>
              )}
              {actionError && <p className="text-xs font-bold text-rose-600 px-1">{actionError}</p>}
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
