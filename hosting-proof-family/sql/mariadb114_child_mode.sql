-- Child mode: an adult hands the phone to an under-13 child (a managed profile
-- with no login). While acting_child_id is set, the session works as that
-- child; the adult's password ends it.
-- Apply BEFORE uploading the bundle that uses it: every request reads it.
ALTER TABLE fhc_sessions
  ADD COLUMN IF NOT EXISTS acting_child_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL AFTER user_id;
