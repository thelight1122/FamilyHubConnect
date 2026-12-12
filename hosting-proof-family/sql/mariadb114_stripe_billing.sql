-- Apply before deploying the Stripe module. No customer PII or API secrets stored here.
CREATE TABLE IF NOT EXISTS fhc_stripe_customers (
 family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 customer_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NULL UNIQUE,
 account_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 livemode TINYINT(1) NOT NULL,
 trial_consumed TINYINT(1) NOT NULL DEFAULT 0,
 reconcile_after DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 created_at DATETIME NOT NULL,
 FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS fhc_stripe_checkouts (
 ref CHAR(32) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 plan VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 price_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 trial TINYINT(1) NOT NULL DEFAULT 0,
 session_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NULL UNIQUE,
 url TEXT NULL,
 state VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 created_at DATETIME NOT NULL,
 expires_at DATETIME NOT NULL,
 KEY idx_stripe_checkout_family (family_id, state),
 FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS fhc_stripe_subscriptions (
 subscription_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 checkout_ref CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 plan VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 price_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 status VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 paid_until DATETIME NULL,
 trial_until DATETIME NULL,
 pending_until DATETIME NULL,
 checked_at DATETIME NOT NULL,
 reconcile_after DATETIME NOT NULL,
 KEY idx_stripe_subscription_family (family_id),
 KEY idx_stripe_subscription_reconcile (reconcile_after),
 FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE,
 FOREIGN KEY (checkout_ref) REFERENCES fhc_stripe_checkouts(ref)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS fhc_stripe_events (
 event_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 body_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 type VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 object_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 state VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'pending',
 attempts INT UNSIGNED NOT NULL DEFAULT 0,
 received_at DATETIME NOT NULL,
 next_attempt_at DATETIME NOT NULL,
 last_error VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
 KEY idx_stripe_events_pending (state, next_attempt_at)
) ENGINE=InnoDB;

-- Old v0.3 grants require fresh Managed Payments verification.
ALTER TABLE fhc_stripe_subscriptions ADD COLUMN IF NOT EXISTS managed_verified TINYINT(1) NOT NULL DEFAULT 0;
