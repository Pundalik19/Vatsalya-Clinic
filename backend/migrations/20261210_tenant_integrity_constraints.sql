-- Apply after 20261209_multi_tenant_foundation.sql.
-- Abort if any existing row could not be assigned to exactly one tenant.
ALTER TABLE clinics MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE patients MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE appointments MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE patient_records MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE revenue_entries MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE expenses MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE seminars MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE seminar_registrations MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE doctor_tasks MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE record_attachments MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE appointment_waitlist MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE appointment_blocks MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE clinic_schedules MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE clinic_capacity_changes MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE other_income_entries MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE contact_messages MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE contact_message_replies MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE appointment_email_reminders MODIFY tenant_id CHAR(36) NOT NULL;
ALTER TABLE security_audit_events MODIFY tenant_id CHAR(36) NOT NULL;

ALTER TABLE clinics
  DROP INDEX slug,
  ADD UNIQUE KEY clinics_tenant_slug_unique (tenant_id, slug),
  ADD UNIQUE KEY clinics_id_tenant_unique (id, tenant_id);

ALTER TABLE patients
  ADD UNIQUE KEY patients_id_tenant_unique (id, tenant_id),
  ADD UNIQUE KEY patients_clinic_tenant_unique (id, clinic_id, tenant_id);

ALTER TABLE appointments
  ADD UNIQUE KEY appointments_id_tenant_unique (id, tenant_id);

ALTER TABLE patient_records
  ADD UNIQUE KEY records_id_patient_tenant_unique (id, patient_id, tenant_id),
  ADD UNIQUE KEY records_id_tenant_unique (id, tenant_id);

ALTER TABLE seminars
  ADD UNIQUE KEY seminars_id_tenant_unique (id, tenant_id);

ALTER TABLE contact_messages
  ADD UNIQUE KEY contact_messages_id_tenant_unique (id, tenant_id);

ALTER TABLE appointments
  ADD CONSTRAINT appointments_clinic_tenant_fk
    FOREIGN KEY (clinic_id, tenant_id) REFERENCES clinics(id, tenant_id),
  ADD CONSTRAINT appointments_patient_tenant_fk
    FOREIGN KEY (patient_id, tenant_id) REFERENCES patients(id, tenant_id);

ALTER TABLE patients
  ADD CONSTRAINT patients_clinic_tenant_fk
    FOREIGN KEY (clinic_id, tenant_id) REFERENCES clinics(id, tenant_id);

ALTER TABLE patient_records
  ADD CONSTRAINT records_clinic_tenant_fk
    FOREIGN KEY (clinic_id, tenant_id) REFERENCES clinics(id, tenant_id),
  ADD CONSTRAINT records_patient_tenant_fk
    FOREIGN KEY (patient_id, tenant_id) REFERENCES patients(id, tenant_id);

ALTER TABLE revenue_entries
  ADD CONSTRAINT revenue_clinic_tenant_fk
    FOREIGN KEY (clinic_id, tenant_id) REFERENCES clinics(id, tenant_id),
  ADD CONSTRAINT revenue_patient_tenant_fk
    FOREIGN KEY (patient_id, tenant_id) REFERENCES patients(id, tenant_id),
  ADD CONSTRAINT revenue_record_tenant_fk
    FOREIGN KEY (record_id, tenant_id) REFERENCES patient_records(id, tenant_id),
  ADD CONSTRAINT revenue_record_patient_tenant_fk
    FOREIGN KEY (record_id, patient_id, tenant_id)
    REFERENCES patient_records(id, patient_id, tenant_id);

ALTER TABLE expenses
  ADD CONSTRAINT expenses_clinic_tenant_fk
    FOREIGN KEY (clinic_id, tenant_id) REFERENCES clinics(id, tenant_id);

ALTER TABLE seminar_registrations
  ADD CONSTRAINT registrations_seminar_tenant_fk
    FOREIGN KEY (seminar_id, tenant_id) REFERENCES seminars(id, tenant_id);

ALTER TABLE record_attachments
  ADD CONSTRAINT attachments_patient_tenant_fk
    FOREIGN KEY (patient_id, tenant_id) REFERENCES patients(id, tenant_id),
  ADD CONSTRAINT attachments_record_patient_tenant_fk
    FOREIGN KEY (record_id, patient_id, tenant_id)
    REFERENCES patient_records(id, patient_id, tenant_id);

ALTER TABLE appointment_waitlist
  ADD CONSTRAINT waitlist_clinic_tenant_fk
    FOREIGN KEY (clinic_id, tenant_id) REFERENCES clinics(id, tenant_id),
  ADD CONSTRAINT waitlist_patient_tenant_fk
    FOREIGN KEY (patient_id, tenant_id) REFERENCES patients(id, tenant_id),
  ADD CONSTRAINT waitlist_booked_appointment_tenant_fk
    FOREIGN KEY (booked_appointment_id, tenant_id) REFERENCES appointments(id, tenant_id);

ALTER TABLE appointment_blocks
  ADD CONSTRAINT blocks_clinic_tenant_fk
    FOREIGN KEY (clinic_id, tenant_id) REFERENCES clinics(id, tenant_id);

ALTER TABLE clinic_schedules
  ADD CONSTRAINT schedules_clinic_tenant_fk
    FOREIGN KEY (clinic_id, tenant_id) REFERENCES clinics(id, tenant_id);

ALTER TABLE clinic_capacity_changes
  ADD CONSTRAINT capacity_clinic_tenant_fk
    FOREIGN KEY (clinic_id, tenant_id) REFERENCES clinics(id, tenant_id);

ALTER TABLE appointment_email_reminders
  ADD CONSTRAINT reminders_appointment_tenant_fk
    FOREIGN KEY (appointment_id, tenant_id) REFERENCES appointments(id, tenant_id);

ALTER TABLE contact_message_replies
  ADD CONSTRAINT replies_message_tenant_fk
    FOREIGN KEY (contact_message_id, tenant_id) REFERENCES contact_messages(id, tenant_id);

ALTER TABLE security_audit_events
  ADD CONSTRAINT security_audit_patient_tenant_fk
    FOREIGN KEY (patient_id, tenant_id) REFERENCES patients(id, tenant_id);
