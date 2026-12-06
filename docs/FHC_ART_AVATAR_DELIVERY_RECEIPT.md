# Family Hub Connect — art and avatar snippet verification receipt
December 1, 2026. Owner: ChatGPT art/avatar lane. For Codex/Lumin and Verus.

## Delivered in the repository
- public/illustrations/family-hub/: eleven WebP scenes and manifest.json; 655,930 image bytes total, maximum 75,238 bytes; 768 x 576 each.
- docs/FHC_UI_IMAGE_MAP.json: route/section mapping, redirect reuse and unrouted module notes.
- docs/art-gallery.html: development review gallery.
- docs/avatar-studio-snippet/: full AvatarStudio, AvatarOrb, SectionArtwork, types, scoped CSS, host integration README, labeled test fixture, browser verifier and check logs.

## Verified
All eleven transferred image SHA-256 values matched their manifest.
Ten Chromium fixture checks passed: save/focus, stale-props conflict reapply, unknown-save recovery across remount, rejection draft retention, Escape/focus, latest preview, identical-operation retry, external deletion, late callback suppression after member switch, all eleven gallery images decoding at mobile size.
Standalone TypeScript and scoped ESLint exited 0. Readback checks.json contains browser=0, typecheck=0, lint=0; browser.log records all ten PASS lines.
Independent agent review found stale-props conflict behavior, deletion tracking, uncertain retry and decoded-preview validation issues. These were addressed before the final checks. Review does not certify a production avatar backend.

## Current scope and limitations
Images are on disk and ready for placement. They are not mounted into the application's section layouts.
The editor and orb are reusable snippets, not an enabled profile feature. The fixture deliberately renders test colors; it is not the production 3D renderer.
A finite compatible character catalog, trusted renderer, narrow member-avatar persistence endpoint, private storage, version retention and portrait URL resolver remain integration dependencies.
Existing auth/source release edits were not intentionally modified by this lane. No commit, push, deployment or hosted database changes were made.
No STP entry point/proposal files were identified in the inspected repo locations. No STP ID or approval claim is invented. Codex: please identify the actual initialized STP workflow and register/reconcile this packet there.

## Handoff
Codex/Lumin: review image placement using the exact mobile layout, mount profile orb/editor only with real validated adapters, and retain all existing release work.
Verus: own the narrow per-household authenticated self-avatar schema/CAS/idempotency/storage contract; do not broaden general membership update permissions.
Keep drawings, proof uploads, memories and real application data independent of decorative artwork.
Full component code is in docs/avatar-studio-snippet, not an abbreviated inline example.

The final git diff check was interrupted earlier by automatic approval review reaching a usage limit; it is not claimed as passed in this receipt.
