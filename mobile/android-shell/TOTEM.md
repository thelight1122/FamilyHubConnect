# Folder Totem: mobile/android-shell

Created: 2026-12-10T03:57:25.529Z

## Folder Reference

Record conventions, ownership, risks, and useful reference information for this folder here.

## Subfolder Elements

- android
- billing-bridge (TS contract for the native Play Billing plugin)

## Append Log

### 2026-12-09 — Play Billing native bridge scaffold (Claude Code, Verus)
- Added `FamilyHubBillingPlugin.java` (`@CapacitorPlugin(name="FamilyHubBilling")`):
  thin native half of the Play Billing bridge — `isAvailable`, `getSubscriptions`,
  `purchase`, `queryPurchases`. It drives only the Google Play Billing Library and
  returns the `purchaseToken`; it never touches the session cookie and stores no
  account token. The web app makes the authenticated `launch`/`verify` calls.
- Added `com.android.billingclient:billing:7.1.1` to `android/app/build.gradle`
  and `com.android.vending.BILLING` to the manifest.
- TS contract: `billing-bridge/family-hub-billing.ts`. Plan + open items:
  `BILLING-BRIDGE-PLAN.md`.
- **Unbuilt / unverified:** no APK built, plugin not compiled against the Billing
  Library, nothing run on a device. Web-app side, Play Console products, and
  server provisioning (service account, Pub/Sub, reconcile cron) remain open.
  Sent to Codex for review 2026-12-09.

