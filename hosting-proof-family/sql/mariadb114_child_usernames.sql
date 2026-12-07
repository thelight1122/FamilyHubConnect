-- Family Hub Connect — usernames for child logins (MariaDB 11.4).
-- Children 13+ often have no email address. An adult gives them a username
-- (and a password) instead; they sign in with either. Email stays the sign-in
-- for adults. Usernames are stored in lower case: 3 to 30 of a-z, 0-9, dot,
-- dash, underscore, starting and ending with a letter or digit, never an '@'.
-- Apply with the Migration User after mariadb114_managed_child_profiles.sql (it does
-- not depend on mariadb114_child_age_check.sql). Safe to run twice.
-- Deploy this BEFORE the API release that reads fhc_users.username.

ALTER TABLE fhc_users
  ADD COLUMN IF NOT EXISTS username VARCHAR(30) CHARACTER SET ascii COLLATE ascii_general_ci NULL DEFAULT NULL AFTER email;

ALTER TABLE fhc_users
  ADD UNIQUE INDEX IF NOT EXISTS uq_fhc_users_username (username);
