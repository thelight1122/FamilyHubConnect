-- Family Hub Connect — age check for existing child logins (MariaDB 11.4).
-- Privacy policy: children under 13 have no login; children 13+ may have one
-- only when a parent or guardian confirms their age. Child logins created
-- before that rule were never age-checked. Each child membership now records
-- the confirmation; a child login without it cannot sign in until an adult in
-- the family either confirms they are 13+ or turns them into a managed
-- profile (no login).
-- Apply with the Migration User after mariadb114_managed_child_profiles.sql.

ALTER TABLE fhc_family_members
  ADD COLUMN IF NOT EXISTS age_confirmed_13_plus TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS age_confirmed_at TIMESTAMP NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS age_confirmed_by_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL;

-- Children who joined from an invite where the adult confirmed 13+ are already checked.
UPDATE fhc_family_members m
  INNER JOIN fhc_family_invites i
    ON i.family_id = m.family_id
   AND i.used_by_user_id = m.user_id
   AND i.role = 'child'
   AND i.age_confirmed_13_plus = 1
   SET m.age_confirmed_13_plus = 1,
       m.age_confirmed_at = COALESCE(i.used_at, UTC_TIMESTAMP()),
       m.age_confirmed_by_user_id = i.created_by_user_id
 WHERE m.role = 'child'
   AND m.managed = 0
   AND m.age_confirmed_13_plus = 0;

-- Sign out unconfirmed child logins now; the API refuses their sessions from here on.
DELETE s FROM fhc_sessions s
  INNER JOIN fhc_family_members m ON m.user_id = s.user_id
 WHERE m.role = 'child'
   AND m.managed = 0
   AND m.status = 'active'
   AND m.age_confirmed_13_plus = 0;
