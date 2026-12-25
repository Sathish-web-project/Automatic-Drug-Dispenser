-- MediMate – Smart Automatic Medicine Dispensing System - Normalized MySQL Database Schema

CREATE DATABASE IF NOT EXISTS smart_medi_dispenser;
USE smart_medi_dispenser;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  phone VARCHAR(32) NOT NULL DEFAULT '',
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('ADMIN', 'CLIENT') NOT NULL DEFAULT 'CLIENT',
  status ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  is_primary_admin TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  last_login TIMESTAMP NULL
);

CREATE TABLE IF NOT EXISTS devices (
  id VARCHAR(64) PRIMARY KEY,
  device_name VARCHAR(120) NOT NULL,
  device_type VARCHAR(80) NOT NULL DEFAULT 'ESP32-Dispenser',
  connection_status ENUM('Online', 'Offline') NOT NULL DEFAULT 'Offline',
  operating_state ENUM('Idle', 'Scheduled', 'Dispensing', 'Dispense Confirmed', 'Dispense Failed', 'Error') NOT NULL DEFAULT 'Idle',
  firmware_version VARCHAR(32) DEFAULT '1.0.0',
  location VARCHAR(120),
  last_communication TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS patients (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  full_name VARCHAR(120) NOT NULL,
  date_of_birth DATE NULL,
  contact_number VARCHAR(32),
  email VARCHAR(160),
  emergency_contact VARCHAR(160),
  address TEXT,
  assigned_device_id VARCHAR(64) NULL,
  medical_notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (assigned_device_id) REFERENCES devices(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS medicines (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  category VARCHAR(80),
  medicine_type VARCHAR(60),
  strength VARCHAR(60),
  dosage_instructions TEXT,
  quantity_available INT NOT NULL DEFAULT 0,
  low_stock_threshold INT NOT NULL DEFAULT 10,
  expiry_date DATE NULL,
  storage_info VARCHAR(160),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS medication_schedules (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patient_id INT NOT NULL,
  medicine_id INT NOT NULL,
  device_id VARCHAR(64) NULL,
  prescribed_dosage VARCHAR(80) NOT NULL,
  scheduled_time TIME NOT NULL,
  frequency ENUM('Daily', 'Weekly', 'Custom') NOT NULL DEFAULT 'Daily',
  time_slot ENUM('Morning', 'Afternoon', 'Evening', 'Night') NOT NULL DEFAULT 'Morning',
  start_date DATE NOT NULL,
  end_date DATE NULL,
  status ENUM('Active', 'Paused', 'Completed') NOT NULL DEFAULT 'Active',
  instructions TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
  FOREIGN KEY (medicine_id) REFERENCES medicines(id) ON DELETE CASCADE,
  FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS dispensing_records (
  id INT AUTO_INCREMENT PRIMARY KEY,
  schedule_id INT NOT NULL,
  patient_id INT NOT NULL,
  medicine_id INT NOT NULL,
  device_id VARCHAR(64) NOT NULL,
  scheduled_at DATETIME NOT NULL,
  dispensed_at DATETIME NULL,
  dispensing_status ENUM('Scheduled', 'Pending', 'Dispensing', 'Dispensed', 'Dispensing Failed', 'Missed') NOT NULL DEFAULT 'Scheduled',
  confirmation_status ENUM('Patient Confirmed', 'Patient Not Confirmed') NOT NULL DEFAULT 'Patient Not Confirmed',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (schedule_id) REFERENCES medication_schedules(id) ON DELETE CASCADE,
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
  FOREIGN KEY (medicine_id) REFERENCES medicines(id) ON DELETE CASCADE,
  FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  category ENUM('Medication Reminder', 'Medication Dispensed', 'Missed Medication', 'Low Medicine Stock', 'Medicine Expiry', 'Device Offline', 'Device Error', 'Caregiver Alert') NOT NULL,
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS device_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  device_id VARCHAR(64) NOT NULL,
  event_type VARCHAR(64) NOT NULL,
  payload JSON NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
);
