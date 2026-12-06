-- Family Hub Connect — Slice 3 MariaDB 11.4 Schema (Family Location Map)
-- Stores each active family member's latest opt-in location check-in.
-- Safe to run via phpMyAdmin on top of mariadb114_auth_and_core.sql.

CREATE TABLE IF NOT EXISTS fhc_family_locations (
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  latitude DECIMAL(10, 7) NOT NULL,
  longitude DECIMAL(10, 7) NOT NULL,
  accuracy_m INT NULL DEFAULT NULL,
  label VARCHAR(120) NOT NULL DEFAULT '',
  sharing_enabled TINYINT(1) NOT NULL DEFAULT 1,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (family_id, user_id),
  KEY idx_fhc_locations_family_updated (family_id, updated_at),
  CONSTRAINT fk_fhc_locations_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_locations_user FOREIGN KEY (user_id) REFERENCES fhc_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
