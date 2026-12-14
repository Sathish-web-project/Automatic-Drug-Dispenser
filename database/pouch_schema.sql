-- Smart Medicine Pouch Collection, Pickup Timer & Emergency Alert Schema
USE smart_medi_dispenser;

CREATE TABLE IF NOT EXISTS collection_timer_settings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  device_id VARCHAR(64) NOT NULL,
  pickup_time_limit_seconds INT NOT NULL DEFAULT 300,
  updated_by INT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS medicine_pouches (
  id VARCHAR(64) PRIMARY KEY,
  dispensing_id INT NOT NULL,
  patient_id INT NOT NULL,
  medicine_id INT NOT NULL,
  device_id VARCHAR(64) NOT NULL,
  dispensed_at DATETIME NOT NULL,
  collection_deadline DATETIME NOT NULL,
  collected_at DATETIME NULL,
  collection_status ENUM('Waiting for Collection', 'Collected', 'Overdue', 'Alert Sent', 'Manually Reviewed') NOT NULL DEFAULT 'Waiting for Collection',
  alarm_activated_at DATETIME NULL,
  alarm_acknowledged_at DATETIME NULL,
  sms_delivery_status ENUM('Not Sent', 'Queued', 'Sent', 'Failed') NOT NULL DEFAULT 'Not Sent',
  email_delivery_status ENUM('Not Sent', 'Queued', 'Sent', 'Failed') NOT NULL DEFAULT 'Not Sent',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
  FOREIGN KEY (medicine_id) REFERENCES medicines(id) ON DELETE CASCADE,
  FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS pouch_collection_events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  pouch_id VARCHAR(64) NOT NULL,
  event_type ENUM('DISPENSED', 'SENSOR_COLLECTED', 'TIMER_EXPIRED', 'ALARM_ON', 'ALARM_ACK') NOT NULL,
  event_timestamp DATETIME NOT NULL,
  notes TEXT,
  FOREIGN KEY (pouch_id) REFERENCES medicine_pouches(id) ON DELETE CASCADE
);
