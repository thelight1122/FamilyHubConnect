# Avatar Studio reusable snippet and image delivery
December 1, 2026.

## Delivered
- Eleven generated cinematic 3D illustrations under public/illustrations/family-hub/.
- manifest.json: actual dimensions, byte counts and SHA-256 hashes. Total 655,930 bytes; largest 75,238 bytes.
- docs/FHC_UI_IMAGE_MAP.json: every inspected routed section mapped to art, redirects separated, unrouted modules explicitly deferred.
- AvatarStudio.tsx: adapter-driven customizable editor, preview cancellation, conflict handling and unknown-save recovery.
- AvatarOrb.tsx: 48px profile portrait launcher with initials fallback and keyboard focus treatment.
- SectionArtwork.tsx: decorative image snippet with reserved dimensions, lazy loading and failure fallback.
- types.ts and avatar-studio.css: complete component contract and scoped styling.

## Scope
These are reusable snippets and verified image files, not an enabled live avatar feature.
No production renderer, immutable character-parts catalog, avatar bucket or member persistence endpoint is fabricated here. AuthContext and existing member permissions have not been changed.
The eleven scene images and the earlier concept board are not interchangeable modular avatar parts.

## Host integration
Import AvatarOrb and AvatarStudio into the owning profile component. Selecting the orb opens the editor.
Pass a stable catalog with exact runtime validation of fields, IDs, compatibility, catalog version and renderer version. Recipe contains selected part IDs only; keep versions pinned in the services/retained pending operation. Do not accept a client-provided owner or external URL.
Pass stable services bound to authenticated user plus household. Services validate decoded preview/final formats and dimensions, perform trusted final rendering, conditionally commit server revisions and recover operation status. An operation's recipe and expected revision are immutable.
Host remembers Pending before any request dispatch and retains it through close/remount. Pending storage is keyed by authenticated user and household. Hydrate it before allowing further writes. Keep unresolved records until confirmed server outcome; an unknown operation is pending, never confirmed rejection.
A status adapter may idempotently replay the same retained request when necessary; it must never allocate a new operation ID merely because a timeout occurred. Retain catalog/renderer versions until resolved. Sign-out hides and invalidates UI results; do not expose another member's pending recipe.
Update the host's saved avatar after onSaved. Do not use auth metadata for role authorization. Self-avatar policy is separate from family_members update authority.
Use a private avatar bucket with opaque references and a trusted short-lived URL resolver. Do not add avatars to family-media without updating reference accounting.
onClose unmounts the editor; underlying pending operation remains recoverable. The parent profile action owns opening state, subject changes and signed URL refresh.
A dialog must be hosted in a document with native dialog support. No orbiting animation is required.

## Art integration
Read docs/FHC_UI_IMAGE_MAP.json and public/illustrations/family-hub/manifest.json.
Use SectionArtwork with the exact id/dimensions from manifest. Images remain 4:3; do not stretch or crop heads into a shallow banner. Start with a compact card or empty-state slot after rendered layout review. Full directory/orb images can reuse approved scenes, as mapped.
Market/Assistant artwork does not assert live functionality. Dashboard and appeal redirects need no independent image slots.
No UI routes were mounted by this delivery; Codex owns final placement in the held candidate.

## Verification
TypeScript standalone check includes vite/client for CSS imports.
Browser fixture is development-only and clearly labeled. Its canvas colors are intentional test output, not pretend 3D assets.
Run node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5191 --strictPort
Run node docs/avatar-studio-snippet/verify.mjs
Read the lane receipt for final verification counts.

## Coordination
.aegis/lanes/chatgpt-art-avatar.md records this work append-only.
No STP proposal ID was found or invented. Tracey reports STP initialized; please supply its actual entry point so the design packet can be registered through the established system.
No commit, push, deployment or hosted database changes were performed.
