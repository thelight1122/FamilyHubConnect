-- Family Hub Connect — Accountability sessions for MariaDB 11.4
-- (docs/SPEC-ACCOUNTABILITY-REFRAME-2026-09-18.md). The API enforces the rules:
--   * Impersonal: a session names a topic, never a defendant.
--   * Mutual: every participant, adult or child, gives an account the same way.
--   * Account before conclusion: until every participant has given an account,
--     each sees only their own; a session closes only once everyone is heard.
--   * Two doors: 'support' and 'accountability'.
-- Safe to import via phpMyAdmin on top of mariadb114_auth_and_core.sql; safe to re-run.

CREATE TABLE IF NOT EXISTS fhc_accountability_sessions (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  door ENUM('support', 'accountability') NOT NULL,
  topic VARCHAR(200) NOT NULL,
  status ENUM('open', 'closed') NOT NULL DEFAULT 'open',
  opened_by_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  opened_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_by_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  closed_at TIMESTAMP NULL DEFAULT NULL,
  common_ground VARCHAR(2000) NOT NULL DEFAULT '',
  KEY idx_fhc_acct_family (family_id, status, opened_at),
  CONSTRAINT fk_fhc_acct_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_session_participants (
  session_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (session_id, user_id),
  KEY idx_fhc_participant_user (user_id),
  CONSTRAINT fk_fhc_participant_session FOREIGN KEY (session_id) REFERENCES fhc_accountability_sessions(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_participant_user FOREIGN KEY (user_id) REFERENCES fhc_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_session_accounts (
  session_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (session_id, user_id),
  CONSTRAINT fk_fhc_account_session FOREIGN KEY (session_id) REFERENCES fhc_accountability_sessions(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_account_user FOREIGN KEY (user_id) REFERENCES fhc_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
