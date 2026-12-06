# Family Hub Connect — Windows Release & Microsoft Store Readiness

**Date:** December 1, 2026
**Authoritative Candidate:** `G:\AEGIS_COMMERCIAL_APP_REPOS\family-hub-codex-store-20261130`
**Branch / Base Commit:** `codex/family-hub-store-20261130` @ `14e6f86265693db1a5e33969e95631b2ca769db6`
**Candidate Fingerprint Reference:** `FAMILY-HUB-PHASE3-CANDIDATE.sha256.json` (`77A432BD60FEFDC13979B24DB64EEB2199BFA3BCBC60BF8E3637A3EFDB53EA39`)

---

## 1. Readiness Classification

| Stage | Status | Notes |
|---|---|---|
| Prepared & Test-Mode Built | **Done** | Zero-Cache-Storage `sw.js`, public `503`/`no-store` offline notice, `updateViaCache: 'none'`, fail-closed Vite legal draft guard preserved. |
| Local Browser / PWA Tested | **Partial** | Chromium PWA registration/cleanup/offline/reconnect checks passed; authenticated E2E regression rerun remains open with Codex. |
| Hosted Tested | **Pending** | Existing Vercel project `familyhubconnect.vercel.app` (HTTP 200 on older source `aae1a73`); environment designation and rollout pending. |
| Packaged (MSIX) | **Pending** | Installed Windows SDK `10.0.26100.7705` (`MakeAppx`, `SignTool`, `WACK`) verified locally; no local PWA Windows host template found. PWABuilder route requires owner authorization + bound hosted URL & verified Partner Center identity. |
| Installed & WACK Tested | **Pending** | Requires generated MSIX + separate local signed test-copy with payload equivalence (ProntoPC pattern) + authorization for local install/trust. |
| Upload-Ready | **No** | Blocked on finalized legal/privacy/audience commitments (fail-closed build gate), commerce selection, authenticated E2E rerun, hosted rollout, Partner Center identity, genuine synthetic screenshots, and installed/WACK verification. |

---

## 2. Publisher & Partner Center Identity (ProntoPC Context Reuse)

- **Established Legal Entity:** `5D Service Solutions Global LLC`
- **Established Publisher Display Name:** `5D Service Solutions Global`
- **Established Publisher CN:** `CN=D4266722-F7B1-45D4-8B71-CC6C75E7273F`
- **Family Hub Product Identity:** `[PENDING READ-ONLY PARTNER CENTER VERIFICATION]` — Not found in local records; do not reuse ProntoPC product ID or reserve duplicates.

---

## 3. Store Listing Draft (Truthful Scope Only — Prototypes Excluded)

- **Product Name:** Family Hub Connect
- **Short Description:** Organize family schedules, chores, finances, health logs, pets, and shared memories in one place.
- **Description:** Family Hub Connect brings your household together in a private workspace. Track chores and rewards, manage family schedules and sports teams, log health and pet care, coordinate family governance, and share memories on a private timeline. *(Omit any unfinished prototype features from final copy once Codex freezes supported initial scope.)*
- **Category:** `[PENDING OWNER SELECTION]` (Lifestyle or Productivity)
- **Commerce / Pricing:** `[PENDING OWNER SELECTION]` — No pricing or monetization claims are implemented or advertised until Tracey selects the commerce model.
- **Network / Offline Facts:** Requires internet connectivity for account sign-in and household data sync. Offline navigation to recognized app routes displays a public `503` reconnect notice; zero private data or signed media is written to Cache Storage.
- **Support / Legal URLs:** `[BLOCKED ON OWNER DECISIONS]` — `public/privacy/index.html` and `public/terms/index.html` remain drafts behind the fail-closed Vite production build gate until actual operator, support contact, account-holder age/consent, and private-vs-shared data deletion practices are confirmed.

---

## 4. Reviewer Notes Template (ProntoPC Format — No Embedded Credentials)

```text
ACCESS:
Family Hub Connect requires a signed-in household account.
  Test Account Email:    [OWNER: insert confirmed synthetic reviewer email]
  Test Account Password: [OWNER: insert confirmed synthetic reviewer password]

LAUNCH & VERIFICATION STEPS:
1. Launch Family Hub Connect from the Start Menu and sign in with the synthetic test account above.
2. Navigate through Dashboard, Chores, Finance Hub, Sports, Health Logs, Pet Hub, and Family Timeline.
3. Resize the window (standard desktop and narrow/snapped width) and verify keyboard navigation.
4. Disconnect network and navigate to an app route to verify the offline reconnect notice; reconnect to restore live app.

COMMERCE & NETWORK FACTS:
- [OWNER/CODEX: insert final approved commerce model once selected.]
- Requires internet access for authentication and household data sync.

SUPPORT:
- Support contact: [OWNER: confirmed monitored support mailbox]
```

---

## 5. Asset & Screenshot Inventory

- **Icons (verified):** `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/maskable-192.png`, `public/icons/maskable-512.png`, `public/icons/store-300.png`.
- **Screenshots (`1920x1080` / `1366x768`, 4+ recommended):** **PENDING** — must be captured from the accepted running candidate with synthetic data only.
