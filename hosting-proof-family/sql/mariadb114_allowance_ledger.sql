-- Family Hub Connect — Slice 4 MariaDB 11.4 Schema (Chore -> Allowance Wallet Ledger)
-- Stripe-Issuing-ready integer-cents ledger per family member.
-- Safe to run via phpMyAdmin on top of mariadb114_chores_rewards_invites.sql.

ALTER TABLE fhc_chores
  ADD COLUMN IF NOT EXISTS reward_cents INT NOT NULL DEFAULT 0 AFTER points;

CREATE TABLE IF NOT EXISTS fhc_allowance_ledger (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  member_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_by_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  chore_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  entry_type ENUM('chore_credit', 'parent_deposit', 'payout', 'adjustment') NOT NULL,
  amount_cents INT NOT NULL,
  note VARCHAR(200) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_fhc_ledger_family_member (family_id, member_user_id, created_at),
  UNIQUE KEY uq_fhc_ledger_chore_credit (chore_id),
  CONSTRAINT fk_fhc_ledger_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_ledger_member FOREIGN KEY (member_user_id) REFERENCES fhc_users(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_ledger_creator FOREIGN KEY (created_by_user_id) REFERENCES fhc_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
