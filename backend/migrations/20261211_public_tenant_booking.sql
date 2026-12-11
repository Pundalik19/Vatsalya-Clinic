-- Apply after 20261210_tenant_integrity_constraints.sql.
-- Public bookings are recorded only for verified tenant domains.

CREATE TABLE tenant_public_rate_limits (
  tenant_id CHAR(36) NOT NULL,
  ip_hash CHAR(64) NOT NULL,
  bucket VARCHAR(32) NOT NULL,
  window_started_at DATETIME NOT NULL,
  request_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, ip_hash, bucket),
  INDEX tenant_public_rate_cleanup_idx (window_started_at),
  CONSTRAINT tenant_public_rate_limits_tenant_fk
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tenant_public_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  action VARCHAR(80) NOT NULL,
  resource_id CHAR(36) DEFAULT NULL,
  ip_hash CHAR(64) DEFAULT NULL,
  request_method VARCHAR(8) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX tenant_public_events_timeline_idx (tenant_id, created_at, id),
  CONSTRAINT tenant_public_events_tenant_fk
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE appointments
  ADD COLUMN public_booking_consent_at DATETIME DEFAULT NULL,
  ADD COLUMN public_booking_consent_version VARCHAR(32) DEFAULT NULL;
