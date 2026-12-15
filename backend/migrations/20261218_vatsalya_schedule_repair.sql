SET @vatsalya_tenant_id = (
  SELECT id FROM tenants WHERE slug = 'vatsalya' AND is_active = 1 LIMIT 1
);
SET @vatsalya_clinic_id = (
  SELECT id FROM clinics
  WHERE tenant_id = @vatsalya_tenant_id AND slug = 'vatsalya-mapusa' AND is_active = 1
  LIMIT 1
);
SET @vatsalya_active_schedule_count = (
  SELECT COUNT(*) FROM clinic_schedules
  WHERE tenant_id = @vatsalya_tenant_id
    AND clinic_id = @vatsalya_clinic_id
    AND is_active = 1
);

DELETE FROM clinic_schedules
WHERE tenant_id = @vatsalya_tenant_id
  AND clinic_id = @vatsalya_clinic_id
  AND @vatsalya_active_schedule_count = 0;

INSERT INTO clinic_schedules
  (tenant_id, clinic_id, day_of_week, session_number, opens_at, closes_at, is_active)
SELECT @vatsalya_tenant_id, @vatsalya_clinic_id, schedule.day_of_week, schedule.session_number,
       schedule.opens_at, schedule.closes_at, schedule.is_active
FROM (
  SELECT 1 AS day_of_week, 1 AS session_number, '09:30:00' AS opens_at, '12:30:00' AS closes_at, 1 AS is_active
  UNION ALL SELECT 1, 2, '16:30:00', '19:00:00', 1
  UNION ALL SELECT 2, 1, '10:00:00', '12:30:00', 1
  UNION ALL SELECT 2, 2, '16:30:00', '19:00:00', 1
  UNION ALL SELECT 3, 1, '09:30:00', '12:30:00', 1
  UNION ALL SELECT 3, 2, '16:30:00', '19:00:00', 1
  UNION ALL SELECT 4, 1, '09:30:00', '12:30:00', 1
  UNION ALL SELECT 4, 2, '16:30:00', '19:00:00', 1
  UNION ALL SELECT 5, 1, '09:30:00', '12:30:00', 1
  UNION ALL SELECT 5, 2, '16:30:00', '19:00:00', 1
  UNION ALL SELECT 6, 1, '10:00:00', '12:30:00', 1
  UNION ALL SELECT 6, 2, '17:00:00', '19:00:00', 1
  UNION ALL SELECT 7, 1, '00:00:00', '00:00:00', 0
  UNION ALL SELECT 7, 2, '00:00:00', '00:00:00', 0
) AS schedule
WHERE @vatsalya_tenant_id IS NOT NULL
  AND @vatsalya_clinic_id IS NOT NULL
  AND @vatsalya_active_schedule_count = 0;
