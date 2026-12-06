-- Family Hub Connect — managed child profiles (MariaDB 11.4).
-- Privacy policy: children under 13 have no login. An adult adds them as a
-- managed profile: an fhc_users row with no email and no password, so it
-- cannot sign in, while every table that points at a member keeps working.
-- Children 13+ may join from an invite only when the adult confirms their age.
-- Apply with the Migration User after mariadb114_auth_and_core.sql.

ALTER TABLE fhc_users
  MODIFY email VARCHAR(255) NULL DEFAULT NULL,
  MODIFY password_hash VARCHAR(255) NULL DEFAULT NULL;

ALTER TABLE fhc_family_members
  ADD COLUMN IF NOT EXISTS managed TINYINT(1) NOT NULL DEFAULT 0;

ALTER TABLE fhc_family_invites
  ADD COLUMN IF NOT EXISTS age_confirmed_13_plus TINYINT(1) NOT NULL DEFAULT 0;

-- Child invites made before this rule had no age confirmation: retire the pending ones.
UPDATE fhc_family_invites
   SET revoked_at = UTC_TIMESTAMP()
 WHERE role = 'child'
   AND age_confirmed_13_plus = 0
   AND used_at IS NULL
   AND revoked_at IS NULL;
