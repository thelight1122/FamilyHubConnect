# Android shell: current release direction

Retains the Capacitor shell, cookie flushing on pause, identity, resources, TLS trust configuration, file provider and HTTPS-only staging navigation.

No Google Play purchase plugin, billing permission, BillingClient dependency, or TypeScript native purchase bridge is included. Premium access comes from server-verified entitlements. Android UI must not show checkout/portal links; subscription and account UI are retained from current main. No Play purchase is required for acceptance.

Earlier EVALUATION/BILLING-BRIDGE-PLAN/TOTEM entries are historical. Their proposed purchase implementation is superseded by this owner decision. Source remains in Git history, not in the active APK.

PR77 is superseded as a Play-purchase implementation. Its independent confirmed-logout fix is preserved in this PR: failed/refused/network logout never pretends that the session ended. No billing schema migration, credential, RTDN setup, family-data mutation, production activation or payment is performed.

This remains a staging candidate, not a signed/store-submitted production release. The server URL and webContentsDebuggingEnabled reflect that staging scope.
