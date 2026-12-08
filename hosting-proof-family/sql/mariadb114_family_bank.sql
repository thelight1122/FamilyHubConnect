-- Family Hub Connect — Family Bank (loans and savings goals) for MariaDB 11.4.
-- Balances come from fhc_allowance_ledger, so the Bank and Allowance pages show
-- the same money. An approved loan adds a 'loan_disbursement' entry there.
-- Safe to import via phpMyAdmin on top of mariadb114_allowance_ledger.sql; safe to re-run.

CREATE TABLE IF NOT EXISTS fhc_loan_requests (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  borrower_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount_cents INT NOT NULL,
  purpose VARCHAR(500) NOT NULL,
  status ENUM('pending', 'approved', 'declined', 'withdrawn') NOT NULL DEFAULT 'pending',
  decided_by_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  decided_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_fhc_loans_family_status (family_id, status, created_at),
  CONSTRAINT fk_fhc_loans_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_loans_borrower FOREIGN KEY (borrower_user_id) REFERENCES fhc_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_savings_goals (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  member_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title VARCHAR(80) NOT NULL,
  target_cents INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_fhc_goal_member (family_id, member_user_id),
  CONSTRAINT fk_fhc_goals_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_goals_member FOREIGN KEY (member_user_id) REFERENCES fhc_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE fhc_allowance_ledger
  MODIFY entry_type ENUM('chore_credit', 'parent_deposit', 'payout', 'adjustment', 'loan_disbursement', 'loan_repayment') NOT NULL,
  ADD COLUMN IF NOT EXISTS loan_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL AFTER chore_id,
  ADD UNIQUE KEY IF NOT EXISTS uq_fhc_ledger_loan (loan_id);
