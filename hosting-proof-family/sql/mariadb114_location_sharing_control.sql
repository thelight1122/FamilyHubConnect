-- Family Hub Connect — adults decide whether a child's location is shared (MariaDB 11.4).
-- When on, the child's app reports its location by itself while it is open;
-- the child has no control. Off by default: an adult switches it on.
-- Import via phpMyAdmin after mariadb114_locations.sql.

ALTER TABLE fhc_family_members
  ADD COLUMN IF NOT EXISTS location_sharing TINYINT(1) NOT NULL DEFAULT 0;
