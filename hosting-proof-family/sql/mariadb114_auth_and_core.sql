-- Family Hub Connect — MariaDB 11.4 Auth, Sessions, Family Core & Invites Schema
-- Zero-Supabase native schema for Namecheap shared cPanel hosting.
-- Apply with the least-privilege Migration User (<cpanel>_fhc_mig).
-- Runtime user (<cpanel>_fhc_app) only needs SELECT, INSERT, UPDATE, DELETE.

CREATE TABLE IF NOT EXISTS fhc_users (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(120) NOT NULL DEFAULT '',
  family_role ENUM('adult', 'child') NOT NULL DEFAULT 'adult',
  avatar_url VARCHAR(512) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_fhc_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_sessions (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  csrf_token CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_fhc_sessions_token_hash (token_hash),
  KEY idx_fhc_sessions_user_expires (user_id, expires_at),
  CONSTRAINT fk_fhc_sessions_user FOREIGN KEY (user_id) REFERENCES fhc_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_families (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  created_by_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_fhc_families_creator FOREIGN KEY (created_by_user_id) REFERENCES fhc_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_family_members (
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  role ENUM('owner', 'adult', 'child') NOT NULL DEFAULT 'adult',
  display_name VARCHAR(120) NOT NULL DEFAULT '',
  status ENUM('active', 'removed') NOT NULL DEFAULT 'active',
  joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  removed_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (family_id, user_id),
  KEY idx_fhc_members_user_status (user_id, status),
  CONSTRAINT fk_fhc_members_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_members_user FOREIGN KEY (user_id) REFERENCES fhc_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_family_invites (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_by_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  code_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  target_email VARCHAR(255) NULL DEFAULT NULL,
  role ENUM('adult', 'child') NOT NULL DEFAULT 'adult',
  expires_at TIMESTAMP NOT NULL,
  used_at TIMESTAMP NULL DEFAULT NULL,
  used_by_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_fhc_invites_code_hash (code_hash),
  KEY idx_fhc_invites_family (family_id),
  CONSTRAINT fk_fhc_invites_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_invites_creator FOREIGN KEY (created_by_user_id) REFERENCES fhc_users(id),
  CONSTRAINT fk_fhc_invites_used_by FOREIGN KEY (used_by_user_id) REFERENCES fhc_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
