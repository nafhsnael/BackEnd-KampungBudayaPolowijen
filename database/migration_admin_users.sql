-- ============================================================
-- File: migration_admin_users.sql
-- Database: kampung_polowijen
-- Deskripsi: Script aman untuk phpMyAdmin (tanpa PREPARE/information_schema)
-- ============================================================

USE kampung_polowijen;

-- 1. Buat tabel users jika belum ada sama sekali
CREATE TABLE IF NOT EXISTS users (
  id            VARCHAR(36)   NOT NULL,
  email         VARCHAR(255)  NOT NULL,
  password_hash VARCHAR(255)  NULL,
  full_name     VARCHAR(150)  NOT NULL,
  username      VARCHAR(100)  NULL,
  role_title    VARCHAR(100)  NULL DEFAULT 'User',
  role          ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  status        ENUM('Aktif', 'Suspended') NOT NULL DEFAULT 'Aktif',
  google_id     VARCHAR(255)  NULL,
  avatar_url    VARCHAR(500)  NULL,
  created_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Tambah kolom ke tabel users (jika tabel lama belum memiliki kolom ini)
ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(100) NULL AFTER full_name;
ALTER TABLE users ADD COLUMN IF NOT EXISTS role_title VARCHAR(100) NULL DEFAULT 'User' AFTER username;
ALTER TABLE users ADD COLUMN IF NOT EXISTS status ENUM('Aktif', 'Suspended') NOT NULL DEFAULT 'Aktif' AFTER role;

-- 3. Buat tabel revoked_tokens jika belum ada
CREATE TABLE IF NOT EXISTS revoked_tokens (
  token_id   VARCHAR(36) NOT NULL,
  expires_at DATETIME    NOT NULL,
  PRIMARY KEY (token_id),
  KEY idx_revoked_tokens_expires_at (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

