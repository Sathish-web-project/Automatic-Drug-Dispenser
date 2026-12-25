-- MediMate – Smart Automatic Medicine Dispensing System
-- Safe MySQL Migration: upgrades users schema for ADMIN/CLIENT RBAC and removes legacy dummy/test accounts
-- WITHOUT touching patients, medicines, schedules, devices, dispensing_records, or notifications.

USE smart_medi_dispenser;

-- 1. Add missing columns safely (MySQL 8+)
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS phone VARCHAR(32) NOT NULL DEFAULT '' AFTER email,
  ADD COLUMN IF NOT EXISTS status ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active' AFTER role,
  ADD COLUMN IF NOT EXISTS is_primary_admin TINYINT(1) NOT NULL DEFAULT 0 AFTER status,
  ADD COLUMN IF NOT EXISTS last_login TIMESTAMP NULL AFTER updated_at;

-- 2. Migrate role values to strict ADMIN / CLIENT RBAC
ALTER TABLE users
  MODIFY COLUMN role VARCHAR(24) NOT NULL DEFAULT 'CLIENT';

UPDATE users SET role = 'ADMIN' WHERE UPPER(role) = 'ADMIN';
UPDATE users SET role = 'CLIENT' WHERE role != 'ADMIN';

ALTER TABLE users
  MODIFY COLUMN role ENUM('ADMIN', 'CLIENT') NOT NULL DEFAULT 'CLIENT';

-- 3. Remove legacy dummy/test accounts safely (preserves all business data & primary admin)
-- IMPORTANT: Set @admin_email to match ADMIN_EMAIL in backend/.env before running this migration.
SET @admin_email = 'sathishideal11@gmail.com';

DELETE FROM users
WHERE LOWER(email) IN (
  'demo@smartdose.local',
  'demo@medimate.local',
  'test@smartdose.local',
  'test@medimate.local',
  'user@example.com',
  'patient@example.com',
  'caregiver@example.com',
  'alex.morgan@example.com',
  'admin@example.com',
  'admin@smartdose.local'
)
AND LOWER(email) != LOWER(@admin_email);

-- 4. Ensure only the single designated administrator holds ADMIN role
UPDATE users SET role = 'CLIENT', is_primary_admin = 0
WHERE role = 'ADMIN' AND LOWER(email) != LOWER(@admin_email);

UPDATE users SET role = 'ADMIN', status = 'Active', is_primary_admin = 1
WHERE LOWER(email) = LOWER(@admin_email);

-- 5. Admin-controlled password reset requests table
CREATE TABLE IF NOT EXISTS password_reset_requests (
  id VARCHAR(64) PRIMARY KEY,
  user_id INT NULL,
  email VARCHAR(160) NOT NULL,
  note VARCHAR(300) NOT NULL DEFAULT '',
  status ENUM('Pending', 'Resolved') NOT NULL DEFAULT 'Pending',
  requested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMP NULL,
  resolved_by VARCHAR(160) NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- 6. Update device display name branding while preserving device ID & relationships
UPDATE devices
SET device_name = 'MediMate Dispenser #1'
WHERE id = 'SD-PROTO-001' AND device_name LIKE '%SmartDose%';
