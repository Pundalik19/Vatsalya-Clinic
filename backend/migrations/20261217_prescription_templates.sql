CREATE TABLE tenant_prescription_templates (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  name VARCHAR(120) NOT NULL,
  diagnosis VARCHAR(255) NOT NULL DEFAULT '',
  notes TEXT NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by CHAR(36) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY prescription_templates_id_tenant_unique (id, tenant_id),
  UNIQUE KEY prescription_templates_name_unique (tenant_id, name),
  INDEX prescription_templates_active_idx (tenant_id, is_active, name),
  CONSTRAINT prescription_templates_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT prescription_templates_creator_fk FOREIGN KEY (created_by) REFERENCES profiles(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tenant_prescription_template_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  template_id BIGINT UNSIGNED NOT NULL,
  medicine_id BIGINT UNSIGNED NOT NULL,
  dose_id BIGINT UNSIGNED NOT NULL,
  frequency VARCHAR(100) NOT NULL,
  duration VARCHAR(100) NOT NULL,
  instructions VARCHAR(500) NOT NULL DEFAULT '',
  sort_order TINYINT UNSIGNED NOT NULL,
  INDEX prescription_template_items_order_idx (tenant_id, template_id, sort_order, id),
  CONSTRAINT prescription_template_items_template_tenant_fk
    FOREIGN KEY (template_id, tenant_id)
    REFERENCES tenant_prescription_templates(id, tenant_id) ON DELETE CASCADE,
  CONSTRAINT prescription_template_items_medicine_tenant_fk
    FOREIGN KEY (medicine_id, tenant_id)
    REFERENCES tenant_prescription_medicines(id, tenant_id),
  CONSTRAINT prescription_template_items_dose_medicine_tenant_fk
    FOREIGN KEY (dose_id, tenant_id, medicine_id)
    REFERENCES tenant_prescription_doses(id, tenant_id, medicine_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
