-- Digital Desk: homework assignments, each child's learning profile, and AI
-- Tutor conversations (kept so adults can see what their child asked).
CREATE TABLE IF NOT EXISTS fhc_desk_assignments (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  child_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title VARCHAR(200) NOT NULL,
  subject VARCHAR(60) NOT NULL DEFAULT '',
  due_date DATE NULL DEFAULT NULL,
  notes TEXT NOT NULL,
  status ENUM('todo', 'done') NOT NULL DEFAULT 'todo',
  created_by_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  done_at TIMESTAMP NULL DEFAULT NULL,
  KEY idx_fhc_desk_assignments (family_id, child_id, status, due_date),
  CONSTRAINT fk_fhc_desk_assign_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_tutor_profiles (
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  child_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  grade VARCHAR(40) NOT NULL DEFAULT '',
  learning_style VARCHAR(300) NOT NULL DEFAULT '',
  focus VARCHAR(500) NOT NULL DEFAULT '',
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (family_id, child_id),
  CONSTRAINT fk_fhc_tutor_profile_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_tutor_messages (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  child_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sender ENUM('child', 'tutor') NOT NULL,
  asked_by_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  subject VARCHAR(60) NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  helped TINYINT(1) NULL DEFAULT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_fhc_tutor_messages (family_id, child_id, created_at),
  CONSTRAINT fk_fhc_tutor_msg_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
