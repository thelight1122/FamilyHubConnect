-- Family Hub Connect — Meal Planner and Shopping List (MariaDB 11.4).
-- Adults plan meals; everyone sees the plan. Adults add shopping items
-- straight to the list; a child's item is a request until an adult approves
-- it. Anyone ticks items off as bought.
-- Import via phpMyAdmin after mariadb114_auth_and_core.sql.

CREATE TABLE IF NOT EXISTS fhc_meal_plan (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  plan_date DATE NOT NULL,
  slot ENUM('breakfast', 'lunch', 'dinner', 'snack') NOT NULL DEFAULT 'dinner',
  title VARCHAR(160) NOT NULL,
  ingredients TEXT NULL,
  notes TEXT NULL,
  created_by_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_fhc_meal_plan_family (family_id, plan_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fhc_shopping_items (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  family_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  name VARCHAR(160) NOT NULL,
  quantity VARCHAR(60) NOT NULL DEFAULT '',
  status ENUM('requested', 'needed', 'bought') NOT NULL DEFAULT 'needed',
  added_by_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  bought_by_user_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  bought_at DATETIME NULL DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_fhc_shopping_family (family_id, status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
