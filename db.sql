USE ual2t95mtkvqty4d;

-- The Stupor Bowl Archive: every MySQL table the API uses, for setting up a new or empty database.
-- Safe to run more than once: existing tables are left alone (CREATE TABLE IF NOT EXISTS).
-- Run it with the database selected, e.g. `USE <DB_SCHEMA>;` first, or `mysql … <DB_SCHEMA> < schema.sql`.
-- utf8mb4 so post content, names and analytics details can hold any character, emoji included.
-- db.sql is a scratch file; keep this one in step with the code instead.

-- Admin logins. password is a bcrypt hash (make one with `node scripts/hash-password.js`).
-- permissions is a 16-character bit string; each position maps to permissionList in auth.js
-- (0 is-admin, 1 new-post, 2 edit-post, 3 delete-post, 4 new-user, 5 edit-user, 6 delete-user,
-- 7 read-racer, 8 edit-racer, 9 read-analytics). "1000000000000000" is a full admin.
CREATE TABLE IF NOT EXISTS users (
  id INT PRIMARY KEY AUTO_INCREMENT,
  full_name VARCHAR(128),
  email VARCHAR(128) UNIQUE NOT NULL,
  password VARCHAR(128) NOT NULL,
  permissions CHAR(16) NOT NULL DEFAULT '0000000000000000',
  date_created TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) DEFAULT CHARSET = utf8mb4;

-- News posts. Soft-deleted: deleted = 1 hides a post everywhere; rows are never removed.
CREATE TABLE IF NOT EXISTS posts (
  id INT PRIMARY KEY AUTO_INCREMENT,
  date_created TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  posted_by INT NOT NULL,
  title VARCHAR(64) NOT NULL,
  content TEXT NOT NULL,
  deleted TINYINT(1) DEFAULT 0
) DEFAULT CHARSET = utf8mb4;

-- Racer sign-ups (the registration form is not in use, but the API and admin pages are).
-- Keep the ENUM options in step with racerOptions in src/data/racerFields.js.
CREATE TABLE IF NOT EXISTS registrations (
  id INT PRIMARY KEY AUTO_INCREMENT,
  date_created TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  race_year INT NOT NULL,
  racer_number INT NOT NULL,
  name VARCHAR(64) NOT NULL,
  email VARCHAR(128) NOT NULL,
  pronouns VARCHAR(32) NOT NULL,
  birthday DATE NOT NULL,
  twin_cities_local BOOL NOT NULL,
  origin_city VARCHAR(32),
  bike_type ENUM('fixed', 'single-speed', 'geared', 'electric') NOT NULL,
  race_type ENUM('stupor', 'speed') NOT NULL,
  gender_category ENUM('open', 'women', 'trans') NOT NULL,
  shirt_size ENUM('extra-small', 'small', 'medium', 'large', 'extra-large') NOT NULL,
  payment_method ENUM('cash', 'venmo', 'sponsored') NOT NULL,
  racer_has_paid BOOL DEFAULT FALSE,
  racer_has_signed_waiver BOOL DEFAULT FALSE,
  UNIQUE KEY registrations_year_number (race_year, racer_number)
) DEFAULT CHARSET = utf8mb4;

-- The last racer number handed out for each race year.
CREATE TABLE IF NOT EXISTS racer_counters (
  race_year INT PRIMARY KEY,
  last_racer_number INT NOT NULL DEFAULT 0
) DEFAULT CHARSET = utf8mb4;

-- Site analytics: one row per page view or interaction. See analytics.js.
CREATE TABLE IF NOT EXISTS analytics (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  date_created TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  visitor_id CHAR(36) NOT NULL,
  session_id CHAR(36) NOT NULL,
  event_name VARCHAR(64) NOT NULL,
  event_detail VARCHAR(255),
  path VARCHAR(255) NOT NULL,
  race_number SMALLINT UNSIGNED,
  referrer_domain VARCHAR(255),
  device_type ENUM('mobile', 'desktop') NOT NULL,
  INDEX analytics_date_created (date_created),
  INDEX analytics_visitor (visitor_id, date_created),
  INDEX analytics_session (session_id, id),
  INDEX analytics_event (event_name, date_created)
) DEFAULT CHARSET = utf8mb4;

drop table users;
-- First admin (fill in, then run once). Get the hash from `node scripts/hash-password.js`.
INSERT INTO users (full_name, email, password, permissions)
VALUES ('Lucas Mace', 'hello@lucasmace.com', '$2b$10$nFFmb6QioqJNXPsbe/57QOh0qVvYjtVhHAeMyja4LHLPjriMQPmUq', '1000000000000000');
