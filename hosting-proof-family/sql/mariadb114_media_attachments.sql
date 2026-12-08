-- Family Hub Connect — photos on Timeline memories and Team Chat messages (MariaDB 11.4).
-- Files use the private media storage from mariadb114_creator_studio.sql (fhc_media).
-- Import via phpMyAdmin after mariadb114_creator_studio.sql.

ALTER TABLE fhc_timeline_entries
  ADD COLUMN IF NOT EXISTS photo_media_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  ADD FOREIGN KEY IF NOT EXISTS fk_fhc_timeline_photo (photo_media_id) REFERENCES fhc_media(id) ON DELETE SET NULL;

ALTER TABLE fhc_team_chat_messages
  ADD COLUMN IF NOT EXISTS attachment_media_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  ADD FOREIGN KEY IF NOT EXISTS fk_fhc_tchat_attachment (attachment_media_id) REFERENCES fhc_media(id) ON DELETE SET NULL;
