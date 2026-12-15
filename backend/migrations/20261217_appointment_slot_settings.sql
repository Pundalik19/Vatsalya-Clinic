ALTER TABLE clinics
  ADD COLUMN slot_duration_minutes TINYINT UNSIGNED NOT NULL DEFAULT 30 AFTER max_daily_bookings,
  ADD COLUMN appointments_per_slot SMALLINT UNSIGNED NOT NULL DEFAULT 2 AFTER slot_duration_minutes;

ALTER TABLE appointments
  ADD INDEX appointments_public_slot_idx (tenant_id, clinic_id, appointment_at, status);

ALTER TABLE clinic_schedules
  ADD INDEX clinic_schedules_public_day_idx (tenant_id, clinic_id, day_of_week, is_active, opens_at);

ALTER TABLE appointment_blocks
  ADD INDEX appointment_blocks_public_window_idx (tenant_id, clinic_id, starts_at, ends_at);

ALTER TABLE patients
  ADD INDEX patients_public_identity_idx (tenant_id, phone, relationship, full_name);

SET @vatsalya_tenant_id = (
  SELECT id FROM tenants WHERE slug = 'vatsalya' AND is_active = 1 LIMIT 1
);
SET @vatsalya_clinic_id = (
  SELECT id FROM clinics
  WHERE tenant_id = @vatsalya_tenant_id AND slug = 'vatsalya-mapusa' AND is_active = 1
  LIMIT 1
);

UPDATE clinics
SET slot_duration_minutes = 30, appointments_per_slot = 2
WHERE id = @vatsalya_clinic_id AND tenant_id = @vatsalya_tenant_id;

DELETE FROM clinic_schedules
WHERE tenant_id = @vatsalya_tenant_id AND clinic_id = @vatsalya_clinic_id;

INSERT INTO clinic_schedules
  (tenant_id, clinic_id, day_of_week, session_number, opens_at, closes_at, is_active)
VALUES
  (@vatsalya_tenant_id, @vatsalya_clinic_id, 1, 1, '09:30:00', '12:30:00', 1),
  (@vatsalya_tenant_id, @vatsalya_clinic_id, 1, 2, '16:30:00', '19:00:00', 1),
  (@vatsalya_tenant_id, @vatsalya_clinic_id, 2, 1, '10:00:00', '12:30:00', 1),
  (@vatsalya_tenant_id, @vatsalya_clinic_id, 2, 2, '16:30:00', '19:00:00', 1),
  (@vatsalya_tenant_id, @vatsalya_clinic_id, 3, 1, '09:30:00', '12:30:00', 1),
  (@vatsalya_tenant_id, @vatsalya_clinic_id, 3, 2, '16:30:00', '19:00:00', 1),
  (@vatsalya_tenant_id, @vatsalya_clinic_id, 4, 1, '09:30:00', '12:30:00', 1),
  (@vatsalya_tenant_id, @vatsalya_clinic_id, 4, 2, '16:30:00', '19:00:00', 1),
  (@vatsalya_tenant_id, @vatsalya_clinic_id, 5, 1, '09:30:00', '12:30:00', 1),
  (@vatsalya_tenant_id, @vatsalya_clinic_id, 5, 2, '16:30:00', '19:00:00', 1),
  (@vatsalya_tenant_id, @vatsalya_clinic_id, 6, 1, '10:00:00', '12:30:00', 1),
  (@vatsalya_tenant_id, @vatsalya_clinic_id, 6, 2, '17:00:00', '19:00:00', 1),
  (@vatsalya_tenant_id, @vatsalya_clinic_id, 7, 1, '00:00:00', '00:00:00', 0),
  (@vatsalya_tenant_id, @vatsalya_clinic_id, 7, 2, '00:00:00', '00:00:00', 0);
