USE smart_medi_dispenser;

INSERT INTO devices (id, device_name, device_type, connection_status, operating_state, firmware_version, location)
VALUES ('SD-PROTO-001', 'SmartDose Dispenser #1', 'ESP32-Dispenser', 'Offline', 'Idle', '1.0.0', 'Home Care Room A')
ON DUPLICATE KEY UPDATE device_name = VALUES(device_name);

INSERT INTO medicines (name, description, category, medicine_type, strength, dosage_instructions, quantity_available, low_stock_threshold, expiry_date)
VALUES
  ('Amoxicillin', 'Broad-spectrum antibiotic', 'Antibiotic', 'Capsule', '500mg', 'Take 1 capsule after meal', 24, 10, '2027-08-01'),
  ('Metformin', 'Blood glucose control', 'Diabetes', 'Tablet', '500mg', 'Take 1 tablet with breakfast', 30, 10, '2027-11-15'),
  ('Atorvastatin', 'Cholesterol management', 'Cardiovascular', 'Tablet', '20mg', 'Take 1 tablet at night', 18, 8, '2027-06-30');
