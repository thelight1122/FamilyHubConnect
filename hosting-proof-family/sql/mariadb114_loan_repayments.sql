-- Family Hub Connect — Family Bank loan repayments (MariaDB 11.4).
-- A repayment is a negative 'loan_repayment' entry in the borrower's allowance
-- ledger, linked by repayment_of_loan_id (loan_id stays unique to the single
-- disbursement). A loan paid in full is marked 'repaid'.
-- Import via phpMyAdmin after mariadb114_family_bank.sql.

ALTER TABLE fhc_allowance_ledger
  ADD COLUMN IF NOT EXISTS repayment_of_loan_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL AFTER loan_id,
  ADD KEY IF NOT EXISTS idx_fhc_ledger_repayment (repayment_of_loan_id);

ALTER TABLE fhc_loan_requests
  MODIFY status ENUM('pending', 'approved', 'declined', 'withdrawn', 'repaid') NOT NULL DEFAULT 'pending';
