# Family Hub Connect — Bounded MariaDB 11.4 Two-Connection Concurrency Test Plan

**Scope:** Isolated authorized MariaDB 11.4 test database only (never run against production tables).
**Current Status:** Planned only — **NOT RUN** locally (SQLite PDO results do not establish InnoDB revocation serialization).

## 1. Objective
Verify that a concurrent member removal (`status = 'removed'`) and an atomic media deletion (`deleteMediaAtomic`) serialize cleanly under MariaDB 11.4 InnoDB without allowing a revoked member to delete media after removal commits.

## 2. Two-Connection Test Sequence (InnoDB `REPEATABLE READ` and `READ COMMITTED`)
- **Setup:** Seed active uploader `u_adult_a` in `fam_a` owning `med_a_test` (`deleted_at IS NULL`).
- **Step 1 (Conn A — Revocation):** `BEGIN; UPDATE fhc_family_members SET status = 'removed', removed_at = CURRENT_TIMESTAMP WHERE family_id = 'fam_a' AND user_id = 'u_adult_a';` *(holds exclusive row lock on membership row; uncommitted)*.
- **Step 2 (Conn B — Concurrent Delete):** Run `deleteMediaAtomic('med_a_test', 'u_adult_a')` using a locking membership check (`EXISTS (SELECT 1 FROM fhc_family_members ... LOCK IN SHARE MODE)` or `FOR SHARE` in MariaDB 11.4).
  - **Expected:** Conn B blocks on Conn A's row lock rather than reading a stale `'active'` snapshot.
- **Step 3 (Conn A — Commit):** `COMMIT;`
- **Step 4 (Conn B — Outcome):** Conn B resumes, sees `status = 'removed'`, updates `0` rows (`rowCount() === 0`), and throws `Forbidden`.
- **Assertion:** `SELECT deleted_at FROM fhc_family_media WHERE id = 'med_a_test'` remains `NULL`.

## 3. Open Policy Boundary (Not Inferred)
- Whether an active family `owner` may delete another uploader's `private` media remains an explicit owner/product policy decision; do not change accepted delete role policy without approval.
