-- Family Hub Connect — Slice 2 MariaDB 11.4 Schema (Chores, Rewards & Invite Columns)
-- Safe to run on top of mariadb114_auth_and_core.sql via phpMyAdmin.

CREATE TABLE IF NOT EXISTS fhc_chores (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title VARCHAR(200) NOT NULL,
  assigned_to VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  points INT NOT NULL DEFAULT 0,
  completed_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_fhc_chores_family (family_id, created_at),
  CONSTRAINT fk_fhc_chores_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_rewards (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title VARCHAR(200) NOT NULL,
  points INT NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_fhc_rewards_family (family_id, created_at),
  CONSTRAINT fk_fhc_rewards_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE fhc_family_invites
  ADD COLUMN IF NOT EXISTS code VARCHAR(32) NOT NULL DEFAULT '' AFTER created_by_user_id,
  ADD COLUMN IF NOT EXISTS display_name VARCHAR(120) NOT NULL DEFAULT '' AFTER role,
  ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMP NULL DEFAULT NULL AFTER used_by_user_id;
