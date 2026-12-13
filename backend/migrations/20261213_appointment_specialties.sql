-- Add tenant-scoped doctor assignment and specialty-aware appointment sections.
ALTER TABLE tenant_memberships
  ADD COLUMN clinical_specialty ENUM('gynecologist', 'pediatrician', 'both') DEFAULT NULL AFTER role;

ALTER TABLE appointments
  ADD COLUMN specialty ENUM('gynecologist', 'pediatrician') DEFAULT NULL AFTER service_type,
  ADD COLUMN doctor_user_id CHAR(36) DEFAULT NULL AFTER specialty,
  ADD INDEX appointments_doctor_schedule_idx (tenant_id, doctor_user_id, appointment_at),
  ADD CONSTRAINT appointments_doctor_membership_fk
    FOREIGN KEY (tenant_id, doctor_user_id)
    REFERENCES tenant_memberships(tenant_id, user_id);
