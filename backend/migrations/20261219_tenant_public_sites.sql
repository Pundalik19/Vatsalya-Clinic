CREATE TABLE tenant_public_sites (
  tenant_id CHAR(36) NOT NULL PRIMARY KEY,
  path_slug VARCHAR(63) NOT NULL UNIQUE,
  template_key VARCHAR(40) NOT NULL DEFAULT 'clinic',
  public_profile JSON NOT NULL,
  is_published TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT tenant_public_sites_tenant_fk
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO tenant_public_sites (tenant_id, path_slug, template_key, public_profile, is_published)
SELECT t.id,
       'vatsalya',
       'family',
       JSON_OBJECT(
         'brand_name', 'Vatsalya',
         'brand_caption', 'MOTHER & CHILD CARE',
         'clinic_name', 'Vatsalya Mother and Child Care Clinic',
         'hero_eyebrow', 'WOMEN · NEWBORNS · GROWING FAMILIES',
         'headline', 'Your Health, Our Priority.',
         'description', 'Thoughtful care for women, little beginnings and every milestone in between — all close to home in Mapusa.',
         'doctor_name', 'Vatsalya Clinic',
         'doctor_role', 'Mother & child care',
         'phone', '+91 98344 60085',
         'email', '',
         'specialties', JSON_ARRAY(
           JSON_OBJECT('value', 'gynecologist', 'label', 'Gynaecology', 'description', 'Women’s health and maternity care'),
           JSON_OBJECT('value', 'pediatrician', 'label', 'Paediatrics', 'description', 'Newborn, child and adolescent care')
         ),
         'services', JSON_ARRAY(
           JSON_OBJECT('value', 'OPD', 'label', 'OPD'),
           JSON_OBJECT('value', 'ENDOSCOPY', 'label', 'Endoscopy'),
           JSON_OBJECT('value', 'MINOR_S1', 'label', 'Procedures'),
           JSON_OBJECT('value', 'MAJOR_S2', 'label', 'Surgeries')
         ),
         'service_highlights', JSON_ARRAY(
           'Women’s health',
           'Paediatrics & newborn care',
           'Vaccination guidance',
           'Lactation support'
         )
       ),
       1
FROM tenants t
WHERE t.slug = 'vatsalya'
  AND NOT EXISTS (
    SELECT 1 FROM tenant_public_sites s WHERE s.tenant_id = t.id OR s.path_slug = 'vatsalya'
  );

INSERT INTO tenant_public_sites (tenant_id, path_slug, template_key, public_profile, is_published)
SELECT t.id,
       'drtanvi',
       'ophthalmology',
       JSON_OBJECT(
         'brand_name', 'Dr. Tanvi’s',
         'brand_caption', 'EYE CARE',
         'clinic_name', 'Dr. Tanvi’s Eye Care',
         'hero_eyebrow', 'OPHTHALMOLOGY · PANAJI & GOA VELHA',
         'headline', 'See clearly. Feel cared for.',
         'description', 'A considered, personal approach to eye care with Dr. Tanvi Poy Raiturkar.',
         'doctor_name', 'Dr. Tanvi Poy Raiturkar',
         'doctor_role', 'Ophthalmologist / Eye Surgeon',
         'credentials', JSON_ARRAY(
           'M.B.B.S., MS Ophthalmology',
           'DNB, FICO (UK), MRCS (Ed)',
           'Fellow of Medical Retina & Phacoemulsification'
         ),
         'registration', 'GMC Reg. No. 3232',
         'experience', '12 years of experience',
         'phone', '+91 75887 66467',
         'email', 'drtanviseyecare@gmail.com',
         'specialties', JSON_ARRAY(
           JSON_OBJECT('value', 'ophthalmologist', 'label', 'Ophthalmology', 'description', 'Eye examination, consultation and follow-up')
         ),
         'services', JSON_ARRAY(
           JSON_OBJECT('value', 'OPD', 'label', 'Eye consultation'),
           JSON_OBJECT('value', 'MINOR_S1', 'label', 'Procedure consultation'),
           JSON_OBJECT('value', 'MAJOR_S2', 'label', 'Surgical consultation')
         ),
         'service_highlights', JSON_ARRAY(
           'Microphaco cataract surgery',
           'Laser phaco procedures',
           'Slit-lamp examination',
           'Ocular allergy care',
           'Myopia control',
           'Vitreoretinal and uvea care',
           'Cornea and ocular-surface care',
           'Refractive and cataract procedures',
           'General eye check-up'
         )
       ),
       1
FROM tenants t
WHERE t.slug = 'dr-tanvis-eye-care'
  AND NOT EXISTS (
    SELECT 1 FROM tenant_public_sites s WHERE s.tenant_id = t.id OR s.path_slug = 'drtanvi'
  );
