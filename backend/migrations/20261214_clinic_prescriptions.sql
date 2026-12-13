CREATE TABLE tenant_prescription_medicines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  name VARCHAR(120) NOT NULL,
  strength VARCHAR(80) NOT NULL DEFAULT '',
  dosage_form VARCHAR(80) NOT NULL DEFAULT '',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by CHAR(36) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY prescription_medicines_id_tenant_unique (id, tenant_id),
  UNIQUE KEY prescription_medicines_name_unique (tenant_id, name, strength, dosage_form),
  INDEX prescription_medicines_active_idx (tenant_id, is_active, name),
  CONSTRAINT prescription_medicines_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT prescription_medicines_creator_fk FOREIGN KEY (created_by) REFERENCES profiles(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tenant_prescription_doses (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  medicine_id BIGINT UNSIGNED NOT NULL,
  dose_label VARCHAR(80) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by CHAR(36) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY prescription_doses_id_tenant_medicine_unique (id, tenant_id, medicine_id),
  UNIQUE KEY prescription_doses_label_unique (tenant_id, medicine_id, dose_label),
  INDEX prescription_doses_active_idx (tenant_id, medicine_id, is_active),
  CONSTRAINT prescription_doses_medicine_tenant_fk
    FOREIGN KEY (medicine_id, tenant_id)
    REFERENCES tenant_prescription_medicines(id, tenant_id),
  CONSTRAINT prescription_doses_creator_fk FOREIGN KEY (created_by) REFERENCES profiles(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE prescriptions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  clinic_id BIGINT UNSIGNED NOT NULL,
  patient_id BIGINT UNSIGNED NOT NULL,
  visit_id BIGINT UNSIGNED DEFAULT NULL,
  prescribed_by CHAR(36) NOT NULL,
  prescribed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  diagnosis VARCHAR(255) NOT NULL DEFAULT '',
  notes TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY prescriptions_id_tenant_unique (id, tenant_id),
  INDEX prescriptions_patient_date_idx (tenant_id, patient_id, prescribed_at),
  CONSTRAINT prescriptions_clinic_tenant_fk
    FOREIGN KEY (clinic_id, tenant_id) REFERENCES clinics(id, tenant_id),
  CONSTRAINT prescriptions_patient_tenant_fk
    FOREIGN KEY (patient_id, tenant_id) REFERENCES patients(id, tenant_id),
  CONSTRAINT prescriptions_visit_patient_tenant_fk
    FOREIGN KEY (visit_id, patient_id, tenant_id)
    REFERENCES patient_records(id, patient_id, tenant_id),
  CONSTRAINT prescriptions_author_fk FOREIGN KEY (prescribed_by) REFERENCES profiles(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE prescription_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  prescription_id BIGINT UNSIGNED NOT NULL,
  medicine_id BIGINT UNSIGNED NOT NULL,
  dose_id BIGINT UNSIGNED NOT NULL,
  medicine_name_snapshot VARCHAR(120) NOT NULL,
  strength_snapshot VARCHAR(80) NOT NULL DEFAULT '',
  dosage_form_snapshot VARCHAR(80) NOT NULL DEFAULT '',
  dose_snapshot VARCHAR(80) NOT NULL,
  frequency VARCHAR(100) NOT NULL,
  duration VARCHAR(100) NOT NULL,
  instructions VARCHAR(500) NOT NULL DEFAULT '',
  sort_order TINYINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX prescription_items_order_idx (tenant_id, prescription_id, sort_order, id),
  CONSTRAINT prescription_items_prescription_tenant_fk
    FOREIGN KEY (prescription_id, tenant_id)
    REFERENCES prescriptions(id, tenant_id) ON DELETE CASCADE,
  CONSTRAINT prescription_items_medicine_tenant_fk
    FOREIGN KEY (medicine_id, tenant_id)
    REFERENCES tenant_prescription_medicines(id, tenant_id),
  CONSTRAINT prescription_items_dose_medicine_tenant_fk
    FOREIGN KEY (dose_id, tenant_id, medicine_id)
    REFERENCES tenant_prescription_doses(id, tenant_id, medicine_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
