-- Family Hub Connect — Family Calendar (MariaDB 11.4).
-- Events are stored in the family's local time. An event with no rows in
-- fhc_calendar_event_members is for everyone; otherwise it is for the listed
-- members (adults always see every event). repeat_rule repeats an event
-- weekly or monthly until repeat_until (or forever).
-- Import via phpMyAdmin after mariadb114_auth_and_core.sql.

CREATE TABLE IF NOT EXISTS fhc_calendar_events (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_by_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title VARCHAR(160) NOT NULL,
  notes TEXT NULL,
  location VARCHAR(160) NOT NULL DEFAULT '',
  starts_at DATETIME NOT NULL,
  ends_at DATETIME NULL DEFAULT NULL,
  all_day TINYINT(1) NOT NULL DEFAULT 0,
  repeat_rule ENUM('none', 'weekly', 'monthly') NOT NULL DEFAULT 'none',
  repeat_until DATE NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_fhc_calendar_family (family_id, starts_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_calendar_event_members (
  event_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (event_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
