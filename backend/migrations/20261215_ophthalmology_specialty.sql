-- Add eye-care appointments without changing existing clinic specialties.
ALTER TABLE tenant_memberships
  MODIFY clinical_specialty ENUM('gynecologist', 'pediatrician', 'ophthalmologist', 'both') DEFAULT NULL;

ALTER TABLE appointments
  MODIFY specialty ENUM('gynecologist', 'pediatrician', 'ophthalmologist') DEFAULT NULL;
