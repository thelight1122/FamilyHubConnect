-- Family Hub Connect — Creator Studio and private family media for MariaDB 11.4.
-- Media files live outside the web root (config 'storage.private_media_root') and
-- are served only to members of the family through /api/family/media/<id>.
-- Safe to import via phpMyAdmin on top of mariadb114_auth_and_core.sql; safe to re-run.

CREATE TABLE IF NOT EXISTS fhc_media (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  uploaded_by_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  mime_type VARCHAR(80) NOT NULL,
  size_bytes INT NOT NULL,
  file_name VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_fhc_media_family (family_id),
  CONSTRAINT fk_fhc_media_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_media_uploader FOREIGN KEY (uploaded_by_user_id) REFERENCES fhc_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_creator_posts (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  author_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind ENUM('photo', 'voice', 'poll') NOT NULL,
  caption VARCHAR(500) NOT NULL DEFAULT '',
  media_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  duration_seconds INT NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_fhc_posts_family (family_id, created_at),
  CONSTRAINT fk_fhc_posts_family FOREIGN KEY (family_id) REFERENCES fhc_families(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_posts_author FOREIGN KEY (author_id) REFERENCES fhc_users(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_posts_media FOREIGN KEY (media_id) REFERENCES fhc_media(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_poll_options (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  post_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  label VARCHAR(120) NOT NULL,
  position INT NOT NULL,
  KEY idx_fhc_options_post (post_id, position),
  CONSTRAINT fk_fhc_options_post FOREIGN KEY (post_id) REFERENCES fhc_creator_posts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_poll_votes (
  post_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  voter_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  option_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (post_id, voter_id),
  CONSTRAINT fk_fhc_votes_post FOREIGN KEY (post_id) REFERENCES fhc_creator_posts(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_votes_option FOREIGN KEY (option_id) REFERENCES fhc_poll_options(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_votes_voter FOREIGN KEY (voter_id) REFERENCES fhc_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_post_likes (
  post_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (post_id, user_id),
  CONSTRAINT fk_fhc_likes_post FOREIGN KEY (post_id) REFERENCES fhc_creator_posts(id) ON DELETE CASCADE,
  CONSTRAINT fk_fhc_likes_user FOREIGN KEY (user_id) REFERENCES fhc_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
