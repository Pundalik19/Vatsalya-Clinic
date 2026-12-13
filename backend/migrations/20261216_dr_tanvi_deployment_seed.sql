-- Apply only to a new, dedicated Dr Tanvi database after migrations 20261209–20261215.
SET @dr_tanvi_tenant_id = (
  SELECT id FROM tenants WHERE slug = 'vatsalya' LIMIT 1
);

UPDATE tenants
SET slug = 'dr-tanvis-eye-care', name = 'DR.TANVIS_EYECARE'
WHERE id = @dr_tanvi_tenant_id;

UPDATE clinics
SET slug = 'dr-tanvi-panaji',
    name = 'Dr. Tanvi''s Eye Care',
    address = 'Shop No. 6, Gomes Building, opposite Delmon Hotel, Panaji, Goa',
    phone = '+91 75887 66467',
    map_url = 'https://maps.google.com/?q=Gomes+Building+opposite+Delmon+Hotel+Panaji+Goa'
WHERE tenant_id = @dr_tanvi_tenant_id AND slug = 'vatsalya-mapusa';

INSERT INTO clinics (tenant_id, slug, name, address, phone, map_url)
SELECT @dr_tanvi_tenant_id,
       'healthway-hospital',
       'Healthway Hospital',
       'Plot No. 132/1 (Part), Ella Village, Kadamba Plateau, Goa Velha, Goa 403402',
       '+91 96372 26467',
       'https://maps.google.com/?q=Healthway+Hospitals+Kadamba+Plateau+Goa+Velha'
WHERE @dr_tanvi_tenant_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM clinics
    WHERE tenant_id = @dr_tanvi_tenant_id AND slug = 'healthway-hospital'
  );

SET @dr_tanvi_panaji_id = (
  SELECT id FROM clinics
  WHERE tenant_id = @dr_tanvi_tenant_id AND slug = 'dr-tanvi-panaji'
  LIMIT 1
);
SET @healthway_hospital_id = (
  SELECT id FROM clinics
  WHERE tenant_id = @dr_tanvi_tenant_id AND slug = 'healthway-hospital'
  LIMIT 1
);

DELETE FROM clinic_schedules WHERE tenant_id = @dr_tanvi_tenant_id;

INSERT INTO clinic_schedules
  (tenant_id, clinic_id, day_of_week, session_number, opens_at, closes_at, is_active)
VALUES
  (@dr_tanvi_tenant_id, @dr_tanvi_panaji_id, 1, 1, '15:00:00', '18:30:00', 1),
  (@dr_tanvi_tenant_id, @dr_tanvi_panaji_id, 1, 2, '00:00:00', '00:00:00', 0),
  (@dr_tanvi_tenant_id, @dr_tanvi_panaji_id, 2, 1, '10:00:00', '13:00:00', 1),
  (@dr_tanvi_tenant_id, @dr_tanvi_panaji_id, 2, 2, '15:00:00', '18:30:00', 1),
  (@dr_tanvi_tenant_id, @dr_tanvi_panaji_id, 3, 1, '15:00:00', '18:30:00', 1),
  (@dr_tanvi_tenant_id, @dr_tanvi_panaji_id, 3, 2, '00:00:00', '00:00:00', 0),
  (@dr_tanvi_tenant_id, @dr_tanvi_panaji_id, 4, 1, '10:00:00', '13:00:00', 1),
  (@dr_tanvi_tenant_id, @dr_tanvi_panaji_id, 4, 2, '15:00:00', '18:30:00', 1),
  (@dr_tanvi_tenant_id, @dr_tanvi_panaji_id, 5, 1, '15:00:00', '18:30:00', 1),
  (@dr_tanvi_tenant_id, @dr_tanvi_panaji_id, 5, 2, '00:00:00', '00:00:00', 0),
  (@dr_tanvi_tenant_id, @dr_tanvi_panaji_id, 6, 1, '10:00:00', '13:00:00', 1),
  (@dr_tanvi_tenant_id, @dr_tanvi_panaji_id, 6, 2, '15:00:00', '18:30:00', 1),
  (@dr_tanvi_tenant_id, @dr_tanvi_panaji_id, 7, 1, '00:00:00', '00:00:00', 0),
  (@dr_tanvi_tenant_id, @dr_tanvi_panaji_id, 7, 2, '00:00:00', '00:00:00', 0),
  (@dr_tanvi_tenant_id, @healthway_hospital_id, 1, 1, '10:00:00', '13:00:00', 1),
  (@dr_tanvi_tenant_id, @healthway_hospital_id, 1, 2, '00:00:00', '00:00:00', 0),
  (@dr_tanvi_tenant_id, @healthway_hospital_id, 2, 1, '00:00:00', '00:00:00', 0),
  (@dr_tanvi_tenant_id, @healthway_hospital_id, 2, 2, '00:00:00', '00:00:00', 0),
  (@dr_tanvi_tenant_id, @healthway_hospital_id, 3, 1, '10:00:00', '13:00:00', 1),
  (@dr_tanvi_tenant_id, @healthway_hospital_id, 3, 2, '00:00:00', '00:00:00', 0),
  (@dr_tanvi_tenant_id, @healthway_hospital_id, 4, 1, '00:00:00', '00:00:00', 0),
  (@dr_tanvi_tenant_id, @healthway_hospital_id, 4, 2, '00:00:00', '00:00:00', 0),
  (@dr_tanvi_tenant_id, @healthway_hospital_id, 5, 1, '10:00:00', '13:00:00', 1),
  (@dr_tanvi_tenant_id, @healthway_hospital_id, 5, 2, '00:00:00', '00:00:00', 0),
  (@dr_tanvi_tenant_id, @healthway_hospital_id, 6, 1, '00:00:00', '00:00:00', 0),
  (@dr_tanvi_tenant_id, @healthway_hospital_id, 6, 2, '00:00:00', '00:00:00', 0),
  (@dr_tanvi_tenant_id, @healthway_hospital_id, 7, 1, '00:00:00', '00:00:00', 0),
  (@dr_tanvi_tenant_id, @healthway_hospital_id, 7, 2, '00:00:00', '00:00:00', 0);
