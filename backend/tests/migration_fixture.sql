INSERT INTO profiles (user_id, full_name, phone, role)
VALUES ('80000000-0000-4000-8000-000000000001', 'Migration Fixture', '+15551234567', 'admin');

INSERT INTO clinics (slug, name, address, phone, map_url)
VALUES (
  'fixture-clinic',
  'Fixture clinic',
  'Test address',
  '0000000000',
  ''
);
SET @fixture_clinic_id = LAST_INSERT_ID();

INSERT INTO patients (patient_code, created_by, full_name, clinic_id)
VALUES (
  'FIXTURE-000001',
  '80000000-0000-4000-8000-000000000001',
  'Migration Fixture Patient',
  @fixture_clinic_id
);
SET @fixture_patient_id = LAST_INSERT_ID();

INSERT INTO patients (patient_code, created_by, full_name, clinic_id)
VALUES (
  'FIXTURE-000002',
  '80000000-0000-4000-8000-000000000001',
  'Second Migration Fixture Patient',
  @fixture_clinic_id
);
SET @second_fixture_patient_id = LAST_INSERT_ID();

INSERT INTO patient_records (
  patient_id, clinic_id, created_by, visited_at, chief_complaint,
  history, diagnosis, treatment_plan, clinical_notes
)
VALUES (
  @second_fixture_patient_id,
  @fixture_clinic_id,
  '80000000-0000-4000-8000-000000000001',
  UTC_TIMESTAMP(),
  '',
  '',
  '',
  '',
  ''
);
