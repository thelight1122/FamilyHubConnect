-- Google Play subscriptions (contract PLAY-BILLING-CONTRACT-v0.1). Off until the
-- 'play' config block is set. A subscription belongs to the family; the adult who
-- bought it is recorded. Purchase rows have no foreign key on purpose: the record
-- of who owns a purchase token must outlive a deleted family, so the token can
-- never be claimed by another family.

-- One row per purchase launch: the opaque reference sent to Google as
-- obfuscatedAccountId, mapping back to the family and adult who started it.
CREATE TABLE IF NOT EXISTS fhc_billing_launches (
  ref CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  product_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  base_plan_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  offer_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  KEY idx_fhc_billing_launches_family (family_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_play_purchases (
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  purchase_token TEXT CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  purchaser_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  launch_ref CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  product_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  base_plan_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  state VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  expiry_at DATETIME NULL DEFAULT NULL,
  acknowledged TINYINT(1) NOT NULL DEFAULT 0,
  linked_from_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  superseded TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_fhc_play_purchases_family (family_id, superseded, expiry_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Google notifications, stored before Google is told they arrived, so none is
-- lost: 'pending' (to process), 'unbound' (token not yet bound to a family; retried
-- for 7 days), 'done', 'failed' (gave up after 20 tries or 7 days unbound).
CREATE TABLE IF NOT EXISTS fhc_billing_rtdn_inbox (
  message_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  purchase_token TEXT CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status ENUM('pending', 'unbound', 'done', 'failed') NOT NULL DEFAULT 'pending',
  attempts INT NOT NULL DEFAULT 0,
  received_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_fhc_billing_rtdn_inbox_status (status, received_at),
  KEY idx_fhc_billing_rtdn_inbox_token (token_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Billing calls per person, for rate limits (kept one hour).
CREATE TABLE IF NOT EXISTS fhc_billing_attempts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  at DATETIME NOT NULL,
  KEY idx_fhc_billing_attempts (user_id, kind, at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
