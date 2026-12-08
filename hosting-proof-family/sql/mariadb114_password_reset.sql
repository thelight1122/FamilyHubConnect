-- Family Hub Connect — password reset by email (MariaDB 11.4).
-- Only a SHA-256 hash of each one-time token is stored. Tokens expire after an
-- hour and work once. Import via phpMyAdmin on top of mariadb114_auth_and_core.sql.

CREATE TABLE IF NOT EXISTS fhc_password_resets (
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_fhc_resets_user (user_id, created_at),
  CONSTRAINT fk_fhc_resets_user FOREIGN KEY (user_id) REFERENCES fhc_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
