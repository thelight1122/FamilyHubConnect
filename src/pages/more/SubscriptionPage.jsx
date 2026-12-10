import { useNavigate } from 'react-router-dom';
import useAuth from '../../context/useAuth';
import useBilling from '../../hooks/useBilling';
import useToast from '../../hooks/useToast';
import Toast from '../../components/Toast';
import { billingCatalog } from '../../config/billing';
import { describeOffer, selectBestOffer } from '../../lib/billing';
import { paths } from '../../config/routes';

// Human-readable feedback for each purchase outcome.
const RESULT_MESSAGE = {
  granted: 'Subscription active — thank you!',
  pending: 'Purchase received; it will activate once Google confirms it.',
  inactive: 'No active subscription was found yet.',
  cancelled: 'Purchase cancelled.',
  unsupported: 'Open Family Hub in the Android app to subscribe.',
  unavailable: 'In-app billing is not available on this device.',
  no_offer: 'That plan is not available on this device yet.',
  already_entitled: 'Your family already has a subscription.',
  rate_limited: 'Too many attempts — please wait a moment and try again.',
  product_not_allowed: 'That plan is not available.',
  launch_failed: 'Could not start the purchase. Please try again.',
  failed: 'Something went wrong. Please try again.',
};

// Render the full ordered pricing (trial -> intro -> recurring) for a plan's
// offer, not just the first phase. Returns null when the offer is not resolved
// for this device/account yet (placeholder catalog, or offers not loaded).
function planPricing(offers, plan) {
  // Show the offer the user would actually get (prefers an eligible free trial),
  // matching what startPurchase will launch/purchase.
  const offer = selectBestOffer(offers, plan.productId, plan.basePlanId, plan.offerId);
  if (!offer) return null;
  return { offer, lines: describeOffer(offer.pricingPhases) };
}

export default function SubscriptionPage() {
  const navigate = useNavigate();
  const { role } = useAuth();
  const { entitlement, loading, native, offers, busy, subscribe, restore } = useBilling();
  const [toast, showToast] = useToast();

  const isAdult = role === 'adult';

  const handleSubscribe = async (plan) => {
    const result = await subscribe(plan);
    showToast(RESULT_MESSAGE[result.status] ?? 'Done.');
  };

  const handleRestore = async () => {
    await restore();
    showToast('Checked for existing purchases.');
  };

  const statusLabel = () => {
    if (loading) return { text: 'Checking your subscription…', tone: 'text-slate-500' };
    if (entitlement?.entitled) {
      return {
        text: entitlement.until ? `Active until ${entitlement.until}` : 'Active',
        tone: 'text-emerald-600',
      };
    }
    if (entitlement?.pending) return { text: 'Pending confirmation from Google', tone: 'text-amber-600' };
    return { text: 'No active subscription', tone: 'text-slate-500' };
  };

  const status = statusLabel();

  return (
    <div className="px-4 sm:px-6 pt-6 pb-8 space-y-6">
      <Toast message={toast} />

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

      {/* Current status */}
      <div className="playful-card p-5 bg-gradient-to-r from-sky-50 via-white to-violet-50 border-sky-100">
        <div className="flex items-center gap-4">
          <span className="material-symbols-outlined text-3xl text-violet-500">workspace_premium</span>
          <div className="flex-1 min-w-0">
            <p className="font-black text-slate-900 text-base">Current plan</p>
            <p className={`text-sm font-bold mt-0.5 ${status.tone}`}>{status.text}</p>
          </div>
        </div>
      </div>

      {/* Pre-live notice: in the Android app but the store products aren't live
          yet, so Google Play has returned no prices. */}
      {isAdult && native && !loading && offers.length === 0 && (
        <div className="playful-card p-4 border-amber-200 bg-amber-50">
          <p className="text-xs font-bold text-amber-700">
            Pricing loads from Google Play and will appear here once the store listing is live.
          </p>
        </div>
      )}

      {!isAdult && (
        <div className="playful-card p-4 border-slate-200">
          <p className="text-sm font-medium text-slate-600">Ask a parent or guardian to manage the family subscription.</p>
        </div>
      )}

      {/* Plans */}
      {isAdult && (
        <div>
          <h2 className="text-xs font-extrabold text-slate-400 uppercase tracking-widest mb-3 px-1">Plans</h2>
          <div className="space-y-3">
            {billingCatalog.map((plan) => {
              const pricing = planPricing(offers, plan);
              // On the native shell we can only purchase a plan whose offer has
              // actually resolved from the store. Off-native the button stays
              // disabled as before (purchase happens in the Android app).
              const canSubscribe =
                native && !busy && entitlement?.entitled !== true && Boolean(pricing);
              return (
                <div key={`${plan.productId}:${plan.basePlanId}:${plan.offerId ?? ''}`} className="playful-card p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-extrabold text-slate-800">{plan.label}</p>
                      {pricing && pricing.lines.length > 0 && (
                        <ul className="mt-1 space-y-0.5">
                          {pricing.lines.map((line, i) => (
                            <li
                              key={i}
                              className={`text-sm font-bold ${i === 0 ? 'text-violet-600' : 'text-slate-500'}`}
                            >
                              {line}
                            </li>
                          ))}
                        </ul>
                      )}
                      {native && !pricing && (
                        <p className="text-xs font-medium text-slate-400 mt-1">Pricing not available yet.</p>
                      )}
                      {plan.blurb && <p className="text-xs font-medium text-slate-400 mt-1">{plan.blurb}</p>}
                    </div>
                    <button
                      onClick={() => handleSubscribe(plan)}
                      disabled={!canSubscribe}
                      className="bg-primary hover:bg-primary-dark disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-extrabold px-4 py-2.5 rounded-xl pixar-btn whitespace-nowrap"
                    >
                      {entitlement?.entitled ? 'Subscribed' : 'Subscribe'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Upcoming benefit teaser (ships on a separate Stripe rail; informational). */}
          <div className="playful-card p-4 mt-3 border-violet-100 bg-gradient-to-r from-violet-50 to-sky-50">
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

          {!native && (
            <p className="text-xs font-medium text-slate-400 mt-3 px-1">
              Subscriptions are purchased in the Family Hub Android app. Open it on your phone to subscribe.
            </p>
          )}

          {native && (
            <button
              onClick={handleRestore}
              disabled={busy}
              className="mt-4 text-xs font-extrabold text-slate-500 hover:text-slate-700 underline disabled:opacity-40"
            >
              Restore purchases
            </button>
          )}
        </div>
      )}
    </div>
  );
}
