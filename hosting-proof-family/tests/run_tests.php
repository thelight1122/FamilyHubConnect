<?php
declare(strict_types=1);

require_once __DIR__ . '/../src/FamilyAuthz.php';

use HostingProofFamily\FamilyAuthz;

/**
 * Focused Family Hub authorization, private-media boundary, and direct DB constraint test suite.
 * Runs locally on SQLite PDO; MariaDB 11.4 engine execution is NOT RUN locally.
 */
$pdo = new PDO('sqlite::memory:');
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->exec('PRAGMA foreign_keys = ON');

$pdo->exec("
CREATE TABLE proof_accounts (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE);
CREATE TABLE fhc_families (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL REFERENCES proof_accounts(id)
);
CREATE TABLE fhc_family_members (
  family_id TEXT NOT NULL REFERENCES fhc_families(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES proof_accounts(id),
  role TEXT NOT NULL CHECK(role IN ('owner','adult','child')),
  status TEXT NOT NULL CHECK(status IN ('active','removed')),
  PRIMARY KEY (family_id, user_id)
);
CREATE TABLE fhc_family_media (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES fhc_families(id) ON DELETE CASCADE,
  uploader_user_id TEXT NOT NULL REFERENCES proof_accounts(id),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('shared','private')),
  storage_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  deleted_at TEXT NULL,
  UNIQUE (id, family_id)
);
CREATE TABLE fhc_family_records (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES fhc_families(id) ON DELETE CASCADE,
  owner_user_id TEXT NOT NULL REFERENCES proof_accounts(id),
  visibility TEXT NOT NULL CHECK(visibility IN ('shared','private')),
  record_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  media_id TEXT NULL,
  media_family_id TEXT NULL,
  CHECK (
    (media_id IS NULL AND media_family_id IS NULL)
    OR (media_id IS NOT NULL AND media_family_id IS NOT NULL AND media_family_id = family_id)
  ),
  FOREIGN KEY (media_id, media_family_id) REFERENCES fhc_family_media(id, family_id)
);
");

// Seed synthetic fixtures (.example.test only)
$pdo->exec("
INSERT INTO proof_accounts VALUES ('u_owner_a', 'owner-a@family.example.test');
INSERT INTO proof_accounts VALUES ('u_adult_a', 'adult-a@family.example.test');
INSERT INTO proof_accounts VALUES ('u_removed_a', 'removed-a@family.example.test');
INSERT INTO proof_accounts VALUES ('u_owner_b', 'owner-b@family.example.test');
INSERT INTO fhc_families VALUES ('fam_a', 'Alpha Family', 'u_owner_a');
INSERT INTO fhc_families VALUES ('fam_b', 'Beta Family', 'u_owner_b');
INSERT INTO fhc_family_members VALUES ('fam_a', 'u_owner_a', 'owner', 'active');
INSERT INTO fhc_family_members VALUES ('fam_a', 'u_adult_a', 'adult', 'active');
INSERT INTO fhc_family_members VALUES ('fam_a', 'u_removed_a', 'adult', 'removed');
INSERT INTO fhc_family_members VALUES ('fam_b', 'u_owner_b', 'owner', 'active');
INSERT INTO fhc_family_media VALUES ('med_a1', 'fam_a', 'u_adult_a', 'shared', 'fam_a/photo1.jpg', 'image/jpeg', 12000, NULL);
INSERT INTO fhc_family_media VALUES ('med_a_priv', 'fam_a', 'u_owner_a', 'private', 'fam_a/health-doc.jpg', 'image/jpeg', 14000, NULL);
INSERT INTO fhc_family_media VALUES ('med_a_priv_adult', 'fam_a', 'u_adult_a', 'private', 'fam_a/adult-private.jpg', 'image/jpeg', 11000, NULL);
INSERT INTO fhc_family_media VALUES ('med_a_dangling', 'fam_a', 'u_owner_a', 'private', 'fam_a/unattached.jpg', 'image/jpeg', 5000, NULL);
INSERT INTO fhc_family_media VALUES ('med_a_rem', 'fam_a', 'u_removed_a', 'shared', 'fam_a/old.jpg', 'image/jpeg', 8000, NULL);
INSERT INTO fhc_family_media VALUES ('med_b1', 'fam_b', 'u_owner_b', 'shared', 'fam_b/photo2.jpg', 'image/jpeg', 9000, NULL);
");

$authz = new FamilyAuthz($pdo);
$passed = 0;

function assertTrue(bool $cond, string $name): void {
    global $passed;
    if (!$cond) { fwrite(STDERR, "FAIL: $name\n"); exit(1); }
    $passed++;
    echo "PASS: $name\n";
}

function assertThrows(callable $fn, string $name): void {
    global $passed;
    try { $fn(); } catch (Throwable $e) {
        $passed++;
        echo "PASS: $name ({$e->getMessage()})\n";
        return;
    }
    fwrite(STDERR, "FAIL: $name (expected exception)\n");
    exit(1);
}

// --- A. Direct SQLite DB constraint tests (CHECK + composite FK) ---
$pdo->exec("INSERT INTO fhc_family_records VALUES ('sql_ok_null', 'fam_a', 'u_owner_a', 'shared', 'note', '{}', NULL, NULL)");
$pdo->exec("INSERT INTO fhc_family_records VALUES ('sql_ok_same', 'fam_a', 'u_owner_a', 'shared', 'note', '{}', 'med_a1', 'fam_a')");
assertTrue(true, 'Direct SQL: legitimate null-pair and same-family pair accepted');

assertThrows(
    fn() => $pdo->exec("INSERT INTO fhc_family_records VALUES ('sql_bad_1', 'fam_a', 'u_owner_a', 'shared', 'note', '{}', 'med_b1', 'fam_a')"),
    'Direct SQL: foreign media with matching-family companion rejected by composite FK'
);
assertThrows(
    fn() => $pdo->exec("INSERT INTO fhc_family_records VALUES ('sql_bad_2', 'fam_a', 'u_owner_a', 'shared', 'note', '{}', 'med_b1', NULL)"),
    'Direct SQL: foreign media with NULL companion rejected by CHECK'
);
assertThrows(
    fn() => $pdo->exec("INSERT INTO fhc_family_records VALUES ('sql_bad_3', 'fam_a', 'u_owner_a', 'shared', 'note', '{}', NULL, 'fam_a')"),
    'Direct SQL: NULL media with nonnull companion rejected by CHECK'
);
assertThrows(
    fn() => $pdo->exec("INSERT INTO fhc_family_records VALUES ('sql_bad_4', 'fam_a', 'u_owner_a', 'shared', 'note', '{}', 'med_nonexistent', 'fam_a')"),
    'Direct SQL: nonnull media with nonexistent ID rejected by composite FK'
);

// --- B. Private vs shared media & attachment boundary tests ---
$authz->createRecord('fam_a', 'u_owner_a', 'private', 'health', '{"note":"Private"}', 'med_a_priv');
assertTrue($authz->readMediaMetadata('med_a_priv', 'u_owner_a')['id'] === 'med_a_priv', 'Private media owner reads own private media');
assertTrue($authz->readMediaMetadata('med_a1', 'u_owner_a')['id'] === 'med_a1', 'Active member reads shared family media');
assertThrows(fn() => $authz->readMediaMetadata('med_a_priv', 'u_adult_a'), 'Other active adult denied reading owner private media');
assertThrows(fn() => $authz->readMediaMetadata('med_a_priv_adult', 'u_owner_a'), 'Active owner denied reading other adult private media');
assertThrows(fn() => $authz->readMediaMetadata('med_a_dangling', 'u_adult_a'), 'Other active adult denied reading unattached private media');
assertThrows(
    fn() => $authz->createRecord('fam_a', 'u_adult_a', 'shared', 'timeline', '{}', 'med_a_priv'),
    'Other member cannot attach someone else private media to shared record'
);
assertThrows(
    fn() => $authz->createRecord('fam_a', 'u_owner_a', 'shared', 'timeline', '{}', 'med_a_priv'),
    'Owner cannot attach private media to shared record'
);

// --- C. Cross-family & removed-member denial ---
assertThrows(fn() => $authz->listVisibleRecords('fam_a', 'u_owner_b'), 'Cross-family record read denied');
assertThrows(fn() => $authz->readMediaMetadata('med_a1', 'u_owner_b'), 'Cross-family media read denied');
assertThrows(fn() => $authz->createRecord('fam_b', 'u_owner_b', 'shared', 'timeline', '{}', 'med_a1'), 'Cross-family media attachment rejected');
assertThrows(fn() => $authz->listVisibleRecords('fam_a', 'u_removed_a'), 'Removed member record read denied');
assertThrows(fn() => $authz->readMediaMetadata('med_a_rem', 'u_removed_a'), 'Removed member media read denied');
assertThrows(fn() => $authz->deleteMedia('med_a_rem', 'u_removed_a'), 'Removed uploader media delete denied');

// --- D. Active uploader & owner delete positive controls + atomic predicate ---
$authz->deleteMedia('med_a1', 'u_adult_a');
assertThrows(fn() => $authz->readMediaMetadata('med_a1', 'u_owner_a'), 'Deleted media no longer readable');
$authz->deleteMediaAtomic('med_a_rem', 'u_owner_a');
assertThrows(fn() => $authz->readMediaMetadata('med_a_rem', 'u_owner_a'), 'Atomic delete: active owner can delete removed-member media');
assertThrows(fn() => $authz->deleteMediaAtomic('med_a_priv', 'u_removed_a'), 'Atomic delete: removed member denied');
assertThrows(fn() => $authz->deleteMediaAtomic('med_a_priv', 'u_adult_a'), 'Atomic delete: non-owner active adult denied on other member media');
assertThrows(fn() => $authz->deleteMediaAtomic('med_a_priv', 'u_owner_b'), 'Atomic delete: cross-family owner denied');
$authz->deleteMediaAtomic('med_a_priv', 'u_owner_a');
assertThrows(fn() => $authz->readMediaMetadata('med_a_priv', 'u_owner_a'), 'Atomic delete: active uploader deletes own media');

echo "ALL $passed TESTS PASSED (SQLite PDO only; MariaDB 11.4 engine execution NOT RUN).\n";
