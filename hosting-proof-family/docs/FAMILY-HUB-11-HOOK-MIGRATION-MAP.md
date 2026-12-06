# Family Hub Connect — 11-Hook & RPC Migration Map (Namecheap PHP + MariaDB 11.4)

**Date:** December 1, 2026
**Authoritative Source Reference:** `G:\AEGIS_COMMERCIAL_APP_REPOS\family-hub-codex-store-20261130` + Verus draft `20261201000100_family_media_membership_and_path_integrity.sql`
**Account Scope Rule:** Share the maintained PHP authentication/session code library with SubMinder, while keeping Family Hub customer accounts and consent **product-scoped** (separate DB/table namespace, never silently merged with SubMinder accounts).

---

## 1. Auth & Media Core Adapters

| Existing Client File | Current Supabase Surface | Namecheap PHP + MariaDB 11.4 Replacement |
|---|---|---|
| `src/context/AuthContext.jsx` | `signInWithPassword`, `signUp`, `signOut`, `resetPasswordForEmail`, `updateUser`, `onAuthStateChange` | `/api/auth/login`, `/api/auth/signup`, `/api/auth/logout`, `/api/auth/me`, `/api/auth/recovery/request`, `/api/auth/recovery/confirm` (HTTPS `Secure; HttpOnly; SameSite=Lax` cookies + CSRF token). |
| `src/lib/media.ts` & `src/hooks/useSignedUrls.ts` | `supabase.storage.from('family-media').upload/remove/createSignedUrl` | `/api/media/upload` (multipart, MIME/size/quota checked, temp-write -> DB insert -> atomic move to `private_media`), `/api/media/{id}` (authenticated streaming enforcing active membership + `visibility='private'` owner-only check), `/api/media/{id}` `DELETE` (active uploader or approved role; blocks removed uploader). |

---

## 2. Complete 11-Hook Domain & RPC Migration Map

| # | Hook File | Domain Tables / RPCs Replaced | Target PHP REST Endpoints | Required Authorization Invariant |
|---|---|---|---|---|
| 1 | `src/hooks/useFamilyCore.ts` | `families`, `family_members`, creator-transfer RPC | `GET/POST /api/family`, `POST /api/family/transfer-owner`, `DELETE /api/family/members/{userId}` | Active membership (`status='active'`); owner-only creator transfer & member removal (atomic transaction). |
| 2 | `src/hooks/useInvites.ts` | `family_invites`, `accept_family_invite` RPC | `GET/POST /api/family/invites`, `POST /api/family/invites/accept`, `DELETE /api/family/invites/{id}` | Adult/owner invite creation; single-use expiring hashed token claim; prevents cross-family join. |
| 3 | `src/hooks/useTimeline.ts` | `timeline_entries` (+ optional `media_id`) | `GET/POST/DELETE /api/family/timeline` | Active member read/write; `CHECK` + composite `FK` enforces `media_family_id = family_id`; private media cannot attach to shared timeline. |
| 4 | `src/hooks/useCreatorStudio.ts` | `creator_studio_items` (+ photo/audio `media_id`) | `GET/POST/DELETE /api/family/creator-studio` | Active member read/write; same-family media constraint + private-media boundary. |
| 5 | `src/hooks/useSports.ts` | `sports_teams`, `sports_events`, `team_chat_messages` | `GET/POST /api/family/sports/*` | Active member family isolation; replace Supabase realtime on team chat with short-interval polling (or SSE if verified on `business151`). |
| 6 | `src/hooks/useFinance.ts` | `finance_accounts`, `finance_transactions`, `family_loans` | `GET/POST /api/family/finance/*` | Active member read; adult/owner role gate for sensitive mutations; audit log append-only. |
| 7 | `src/hooks/useHealth.ts` | `health_profiles`, `health_logs`, `medications` | `GET/POST/DELETE /api/family/health/*` | Strict `private` vs `shared` record + media visibility enforcement; cross-family and removed-member denial. |
| 8 | `src/hooks/usePets.ts` | `pets`, `pet_care_logs` | `GET/POST/DELETE /api/family/pets/*` | Active family member isolation. |
| 9 | `src/hooks/useConstitution.ts` | `family_constitution`, `family_rules` | `GET/PUT /api/family/constitution` | Active member read; adult/owner edit. |
| 10 | `src/hooks/useAccountability.ts` | `chores`, `rewards`, `family_court_cases`, `governance_appeals` | `GET/POST/PATCH /api/family/accountability/*` | Active member read; role-aware approval/ruling actions. |
| 11 | `src/hooks/useMaintenance.ts` | `household_maintenance_tasks` | `GET/POST/PATCH /api/family/maintenance/*` | Active family member isolation. |

---

## 3. Concurrency & Policy Gates Before Production
1. **Atomic membership predicates:** Replace separate `SELECT` + write with transactional/locking membership predicates so a concurrent member removal cannot race a media delete or record write.
2. **Role delete policy:** Confirm whether non-owner active adults may delete other members' shared media (preserving approved existing role behavior).
3. **MariaDB 11.4 execution:** Execute real MariaDB 11.4 DDL + foreign-key + concurrency tests on an isolated staging DB (SQLite results remain local feasibility only).
