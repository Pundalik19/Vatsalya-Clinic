-- Apply to the dedicated Vatsalya MySQL database after the base schema.
-- Never point this project at another clinic's live database.

CREATE TABLE tenants (
  id CHAR(36) NOT NULL PRIMARY KEY,
  slug VARCHAR(63) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tenant_memberships (
  tenant_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  role ENUM('owner', 'admin', 'doctor', 'receptionist', 'custom') NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, user_id),
  INDEX tenant_memberships_user_idx (user_id, is_active),
  CONSTRAINT tenant_memberships_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  CONSTRAINT tenant_memberships_user_fk FOREIGN KEY (user_id) REFERENCES profiles(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tenant_member_permissions (
  tenant_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  permission_code VARCHAR(80) NOT NULL,
  is_allowed TINYINT(1) NOT NULL,
  updated_by CHAR(36) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, user_id, permission_code),
  CONSTRAINT tenant_member_permissions_membership_fk
    FOREIGN KEY (tenant_id, user_id) REFERENCES tenant_memberships(tenant_id, user_id) ON DELETE CASCADE,
  CONSTRAINT tenant_member_permissions_editor_fk FOREIGN KEY (updated_by) REFERENCES profiles(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tenant_domains (
  id CHAR(36) NOT NULL PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  hostname VARCHAR(253) NOT NULL UNIQUE,
  verification_token CHAR(64) NOT NULL,
  is_verified TINYINT(1) NOT NULL DEFAULT 0,
  verified_at DATETIME DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT tenant_domains_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  INDEX tenant_domains_lookup_idx (hostname, is_verified)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tenant_audit_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  actor_id CHAR(36) NOT NULL,
  action VARCHAR(100) NOT NULL,
  resource_type VARCHAR(80) NOT NULL,
  resource_id VARCHAR(80) DEFAULT NULL,
  changed_fields JSON DEFAULT NULL,
  request_method VARCHAR(8) NOT NULL,
  ip_hash CHAR(64) DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX tenant_audit_timeline_idx (tenant_id, created_at, id),
  INDEX tenant_audit_actor_idx (tenant_id, actor_id, created_at),
  CONSTRAINT tenant_audit_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT tenant_audit_actor_fk FOREIGN KEY (actor_id) REFERENCES profiles(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A single initial tenant preserves the Vatsalya setup data in this database.
INSERT INTO tenants (id, slug, name)
SELECT UUID(), 'vatsalya', 'Vatsalya Mother and Child Care Clinic'
WHERE NOT EXISTS (SELECT 1 FROM tenants WHERE slug = 'vatsalya');
SET @initial_tenant_id = (
  SELECT id FROM tenants WHERE slug = 'vatsalya' LIMIT 1
);

ALTER TABLE clinics ADD COLUMN tenant_id CHAR(36) NULL AFTER id;
ALTER TABLE patients ADD COLUMN tenant_id CHAR(36) NULL AFTER id;
ALTER TABLE appointments ADD COLUMN tenant_id CHAR(36) NULL AFTER id;
ALTER TABLE patient_records ADD COLUMN tenant_id CHAR(36) NULL AFTER id;
ALTER TABLE revenue_entries ADD COLUMN tenant_id CHAR(36) NULL AFTER id;
ALTER TABLE expenses ADD COLUMN tenant_id CHAR(36) NULL AFTER id;
ALTER TABLE seminars ADD COLUMN tenant_id CHAR(36) NULL AFTER id;
ALTER TABLE seminar_registrations ADD COLUMN tenant_id CHAR(36) NULL AFTER id;
ALTER TABLE doctor_tasks ADD COLUMN tenant_id CHAR(36) NULL AFTER id;
ALTER TABLE record_attachments ADD COLUMN tenant_id CHAR(36) NULL AFTER id;
ALTER TABLE appointment_waitlist ADD COLUMN tenant_id CHAR(36) NULL AFTER id;
ALTER TABLE appointment_blocks ADD COLUMN tenant_id CHAR(36) NULL AFTER id;
ALTER TABLE clinic_schedules ADD COLUMN tenant_id CHAR(36) NULL AFTER clinic_id;
ALTER TABLE clinic_capacity_changes ADD COLUMN tenant_id CHAR(36) NULL AFTER clinic_id;
ALTER TABLE other_income_entries ADD COLUMN tenant_id CHAR(36) NULL AFTER id;
ALTER TABLE contact_messages ADD COLUMN tenant_id CHAR(36) NULL AFTER id;
ALTER TABLE contact_message_replies ADD COLUMN tenant_id CHAR(36) NULL AFTER id;
ALTER TABLE appointment_email_reminders ADD COLUMN tenant_id CHAR(36) NULL AFTER id;
ALTER TABLE security_audit_events ADD COLUMN tenant_id CHAR(36) NULL AFTER id;

UPDATE clinics SET tenant_id = @initial_tenant_id;
UPDATE patients SET tenant_id = @initial_tenant_id;
UPDATE appointments SET tenant_id = @initial_tenant_id;
UPDATE patient_records SET tenant_id = @initial_tenant_id;
UPDATE revenue_entries SET tenant_id = @initial_tenant_id;
UPDATE expenses SET tenant_id = @initial_tenant_id;
UPDATE seminars SET tenant_id = @initial_tenant_id;
UPDATE seminar_registrations SET tenant_id = @initial_tenant_id;
UPDATE doctor_tasks SET tenant_id = @initial_tenant_id;
UPDATE record_attachments SET tenant_id = @initial_tenant_id;
UPDATE appointment_waitlist SET tenant_id = @initial_tenant_id;
UPDATE appointment_blocks SET tenant_id = @initial_tenant_id;
UPDATE clinic_schedules SET tenant_id = @initial_tenant_id;
UPDATE clinic_capacity_changes SET tenant_id = @initial_tenant_id;
UPDATE other_income_entries SET tenant_id = @initial_tenant_id;
UPDATE contact_messages SET tenant_id = @initial_tenant_id;
UPDATE contact_message_replies r
JOIN contact_messages m ON m.id = r.contact_message_id
SET r.tenant_id = m.tenant_id;
UPDATE appointment_email_reminders r
JOIN appointments a ON a.id = r.appointment_id
SET r.tenant_id = a.tenant_id;
UPDATE security_audit_events e
JOIN patients p ON p.id = e.patient_id
SET e.tenant_id = p.tenant_id;

INSERT INTO clinics (tenant_id, slug, name, address, phone, map_url)
SELECT @initial_tenant_id,
       'vatsalya-mapusa',
       'Vatsalya Mother and Child Care Clinic',
       'Office 10, Third Floor, Buildmore Business Park, Ximer, near Navtara, Khorlim, Mapusa, Goa 403507',
       '+91 98344 60085',
       'https://maps.google.com/?q=Office+10+Buildmore+Business+Park+Mapusa+Goa'
WHERE NOT EXISTS (
  SELECT 1 FROM clinics WHERE tenant_id = @initial_tenant_id AND slug = 'vatsalya-mapusa'
);
SET @vatsalya_clinic_id = (
  SELECT id FROM clinics
  WHERE tenant_id = @initial_tenant_id AND slug = 'vatsalya-mapusa'
  LIMIT 1
);
INSERT INTO clinic_schedules (tenant_id, clinic_id, day_of_week, session_number, opens_at, closes_at, is_active)
VALUES
  (@initial_tenant_id, @vatsalya_clinic_id, 1, 1, '09:30:00', '12:30:00', 1),
  (@initial_tenant_id, @vatsalya_clinic_id, 1, 2, '16:30:00', '19:00:00', 1),
  (@initial_tenant_id, @vatsalya_clinic_id, 2, 1, '10:00:00', '12:30:00', 1),
  (@initial_tenant_id, @vatsalya_clinic_id, 2, 2, '16:30:00', '19:00:00', 1),
  (@initial_tenant_id, @vatsalya_clinic_id, 3, 1, '09:30:00', '12:30:00', 1),
  (@initial_tenant_id, @vatsalya_clinic_id, 3, 2, '16:30:00', '19:00:00', 1),
  (@initial_tenant_id, @vatsalya_clinic_id, 4, 1, '09:30:00', '12:30:00', 1),
  (@initial_tenant_id, @vatsalya_clinic_id, 4, 2, '16:30:00', '19:00:00', 1),
  (@initial_tenant_id, @vatsalya_clinic_id, 5, 1, '09:30:00', '12:30:00', 1),
  (@initial_tenant_id, @vatsalya_clinic_id, 5, 2, '16:30:00', '19:00:00', 1),
  (@initial_tenant_id, @vatsalya_clinic_id, 6, 1, '10:00:00', '12:30:00', 1),
  (@initial_tenant_id, @vatsalya_clinic_id, 6, 2, '17:00:00', '19:00:00', 1),
  (@initial_tenant_id, @vatsalya_clinic_id, 7, 1, '00:00:00', '00:00:00', 0),
  (@initial_tenant_id, @vatsalya_clinic_id, 7, 2, '00:00:00', '00:00:00', 0);

ALTER TABLE clinics ADD INDEX clinics_tenant_idx (tenant_id, is_active);
ALTER TABLE patients ADD INDEX patients_tenant_idx (tenant_id, created_at);
ALTER TABLE appointments ADD INDEX appointments_tenant_idx (tenant_id, appointment_at, status);
ALTER TABLE patient_records ADD INDEX patient_records_tenant_idx (tenant_id, visited_at);
ALTER TABLE revenue_entries ADD INDEX revenue_tenant_idx (tenant_id, paid_at, payment_status);
ALTER TABLE expenses ADD INDEX expenses_tenant_idx (tenant_id, spent_at);
ALTER TABLE seminars ADD INDEX seminars_tenant_idx (tenant_id, seminar_at);
ALTER TABLE seminar_registrations ADD INDEX seminar_registrations_tenant_idx (tenant_id, seminar_id);
ALTER TABLE doctor_tasks ADD INDEX doctor_tasks_tenant_idx (tenant_id, due_at);
ALTER TABLE record_attachments ADD INDEX attachments_tenant_idx (tenant_id, record_id);
ALTER TABLE appointment_waitlist ADD INDEX waitlist_tenant_idx (tenant_id, appointment_at, status);
ALTER TABLE appointment_blocks ADD INDEX blocks_tenant_idx (tenant_id, starts_at, ends_at);
ALTER TABLE other_income_entries ADD INDEX other_income_tenant_idx (tenant_id, received_at);
ALTER TABLE contact_messages ADD INDEX contact_messages_tenant_idx (tenant_id, created_at);
ALTER TABLE contact_message_replies ADD INDEX contact_replies_tenant_idx (tenant_id, contact_message_id);
ALTER TABLE appointment_email_reminders ADD INDEX reminders_tenant_idx (tenant_id, status, scheduled_for);
ALTER TABLE security_audit_events ADD INDEX security_audit_tenant_idx (tenant_id, occurred_at);

ALTER TABLE clinics
  ADD CONSTRAINT clinics_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE patients
  ADD CONSTRAINT patients_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE appointments
  ADD CONSTRAINT appointments_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE patient_records
  ADD CONSTRAINT patient_records_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE revenue_entries
  ADD CONSTRAINT revenue_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE expenses
  ADD CONSTRAINT expenses_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE seminars
  ADD CONSTRAINT seminars_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE seminar_registrations
  ADD CONSTRAINT seminar_registrations_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE doctor_tasks
  ADD CONSTRAINT doctor_tasks_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE record_attachments
  ADD CONSTRAINT attachments_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE appointment_waitlist
  ADD CONSTRAINT waitlist_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE appointment_blocks
  ADD CONSTRAINT blocks_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE clinic_schedules
  ADD CONSTRAINT clinic_schedules_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE clinic_capacity_changes
  ADD CONSTRAINT clinic_capacity_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE other_income_entries
  ADD CONSTRAINT other_income_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE contact_messages
  ADD CONSTRAINT contact_messages_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE contact_message_replies
  ADD CONSTRAINT contact_replies_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE appointment_email_reminders
  ADD CONSTRAINT reminders_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE security_audit_events
  ADD CONSTRAINT security_audit_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id);

INSERT INTO tenant_memberships (tenant_id, user_id, role)
SELECT @initial_tenant_id, user_id, 'owner'
FROM profiles
WHERE role = 'admin';
