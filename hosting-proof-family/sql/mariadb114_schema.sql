-- Family Hub Connect — MariaDB 11.4 Feasibility Schema (Spike Model Only)
-- Shared ID contract: all ID columns use VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin
-- (must match shared proof_accounts.id type/charset/collation before MariaDB FK execution).
-- NOTE: fhc_family_records is a feasibility spike model only, not a replacement for
-- Family Hub's full domain tables/RPC semantics.

CREATE TABLE IF NOT EXISTS fhc_families (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  created_by_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_fhc_families_creator FOREIGN KEY (created_by_user_id) REFERENCES proof_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_family_members (
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  role ENUM('owner', 'adult', 'child') NOT NULL DEFAULT 'adult',
  status ENUM('active', 'removed') NOT NULL DEFAULT 'active',
  joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  removed_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (family_id, user_id),
  KEY idx_fhc_members_user_status (user_id, status),
  CONSTRAINT fk_fhc_members_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_members_user FOREIGN KEY (user_id) REFERENCES proof_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_family_media (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  uploader_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  visibility ENUM('shared', 'private') NOT NULL DEFAULT 'private',
  storage_key VARCHAR(255) NOT NULL UNIQUE,
  mime_type VARCHAR(120) NOT NULL,
  byte_size BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  UNIQUE KEY uq_fhc_media_id_family (id, family_id),
  CONSTRAINT fk_fhc_media_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_media_uploader FOREIGN KEY (uploader_user_id) REFERENCES proof_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_family_records (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  owner_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  visibility ENUM('shared', 'private') NOT NULL DEFAULT 'shared',
  record_type VARCHAR(64) NOT NULL,
  payload_json JSON NOT NULL,
  media_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  media_family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_fhc_records_media_family_consistency CHECK (
    (media_id IS NULL AND media_family_id IS NULL)
    OR (media_id IS NOT NULL AND media_family_id IS NOT NULL AND media_family_id = family_id)
  ),
  CONSTRAINT fk_fhc_records_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_records_owner FOREIGN KEY (owner_user_id) REFERENCES proof_accounts(id),
  CONSTRAINT fk_fhc_records_media_same_family FOREIGN KEY (media_id, media_family_id)
    REFERENCES fhc_family_media(id, family_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
