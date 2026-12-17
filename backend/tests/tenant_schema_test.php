<?php
declare(strict_types=1);

$dsn = getenv('MYSQL_TEST_DSN');
$username = getenv('MYSQL_TEST_USER') ?: 'root';
$password = getenv('MYSQL_TEST_PASSWORD') ?: '';
if (!is_string($dsn) || $dsn === '') {
    fwrite(STDERR, "Set MYSQL_TEST_DSN to a migrated test database.\n");
    exit(2);
}

$db = new PDO($dsn, $username, $password, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);

$profileDisplayId = $db->query("SHOW COLUMNS FROM profiles LIKE 'id'")->fetch();
if (
    !$profileDisplayId
    || !str_contains(strtolower((string)$profileDisplayId['Type']), 'bigint')
    || !str_contains(strtolower((string)$profileDisplayId['Type']), 'unsigned')
    || !str_contains(strtolower((string)$profileDisplayId['Extra']), 'auto_increment')
) {
    throw new RuntimeException('Profiles must have a numeric auto-increment display ID.');
}

$fixture = $db->query(
    "SELECT t.id AS tenant_id, c.id AS clinic_id, p.id AS patient_id, r.id AS record_id
     FROM tenants t
     JOIN clinics c ON c.tenant_id = t.id
     JOIN patients p ON p.tenant_id = t.id AND p.patient_code = 'FIXTURE-000001'
                       AND p.clinic_id = c.id
     JOIN patient_records r ON r.tenant_id = t.id
     WHERE t.slug = 'vatsalya'
     LIMIT 1"
)->fetch();
if (!$fixture) {
    throw new RuntimeException('The migration fixture tenant, clinic, and patient are missing.');
}

$secondTenantId = '90000000-0000-4000-8000-000000000001';
$db->prepare('INSERT INTO tenants (id, slug, name) VALUES (?, ?, ?)')
    ->execute([$secondTenantId, 'second-migration-fixture', 'Second fixture']);
$db->prepare(
    'INSERT INTO clinics (tenant_id, slug, name, address, phone, map_url)
     VALUES (?, ?, ?, ?, ?, ?)'
)->execute([
    $secondTenantId,
    'fixture-clinic',
    'Second clinic',
    'Test address',
    '0000000000',
    '',
]);
$secondClinicId = $db->lastInsertId();

$expectConstraintViolation = static function (callable $attempt, string $failureMessage): void {
    try {
        $attempt();
    } catch (PDOException $error) {
        if (str_starts_with((string)$error->getCode(), '23')) {
            return;
        }
        throw $error;
    }
    throw new RuntimeException($failureMessage);
};

$expectConstraintViolation(
    static function () use ($db, $secondTenantId, $secondClinicId, $fixture): void {
        $db->prepare(
        'INSERT INTO appointments (tenant_id, clinic_id, patient_id, appointment_at)
         VALUES (?, ?, ?, UTC_TIMESTAMP())'
        )->execute([
            $secondTenantId,
            $secondClinicId,
            $fixture['patient_id'],
        ]);
    },
    'The database accepted an appointment linking a clinic to another tenant’s patient.',
);

$expectConstraintViolation(
    static function () use ($db, $secondTenantId, $secondClinicId, $fixture): void {
        $db->prepare(
            'INSERT INTO patient_records
             (tenant_id, patient_id, clinic_id, created_by, visited_at,
              chief_complaint, history, diagnosis, treatment_plan, clinical_notes)
             VALUES (?, ?, ?, ?, UTC_TIMESTAMP(), ?, ?, ?, ?, ?)'
        )->execute([
            $secondTenantId,
            $fixture['patient_id'],
            $secondClinicId,
            '80000000-0000-4000-8000-000000000001',
            '',
            '',
            '',
            '',
            '',
        ]);
    },
    'The database accepted a patient record linked across tenants.',
);

$expectConstraintViolation(
    static function () use ($db, $fixture): void {
        $db->prepare(
            'INSERT INTO revenue_entries
             (invoice_number, clinic_id, patient_id, record_id, entered_by,
              amount, tenant_id)
             VALUES (?, ?, ?, ?, ?, 1.00, ?)'
        )->execute([
            'FIXTURE-CROSS-001',
            $fixture['clinic_id'],
            $fixture['patient_id'],
            $fixture['record_id'],
            '80000000-0000-4000-8000-000000000001',
            $fixture['tenant_id'],
        ]);
    },
    'The database accepted a bill linked to another patient’s visit.',
);

$nullableTenantColumns = (int)$db->query(
    "SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND COLUMN_NAME = 'tenant_id'
       AND IS_NULLABLE = 'YES'
       AND TABLE_NAME IN (
         'clinics', 'patients', 'appointments', 'patient_records', 'revenue_entries',
         'expenses', 'seminars', 'seminar_registrations', 'doctor_tasks', 'record_attachments',
         'appointment_waitlist', 'appointment_blocks', 'clinic_schedules', 'clinic_capacity_changes',
         'other_income_entries', 'contact_messages', 'contact_message_replies',
         'appointment_email_reminders', 'security_audit_events'
       )"
)->fetchColumn();
if ($nullableTenantColumns !== 0) {
    throw new RuntimeException('Some tenant ownership columns are still nullable.');
}

$autoIncrementIds = (int)$db->query(
    "SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME IN (
         'clinics', 'patients', 'appointments', 'patient_records',
         'revenue_entries', 'expenses', 'seminars'
       )
       AND COLUMN_NAME = 'id'
       AND DATA_TYPE = 'bigint'
       AND EXTRA LIKE '%auto_increment%'"
)->fetchColumn();
if ($autoIncrementIds !== 7) {
    throw new RuntimeException('Core clinic and patient records must use auto-increment integer IDs.');
}

$appointmentSlotColumns = (int)$db->query(
    "SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'clinics'
       AND COLUMN_NAME IN ('slot_duration_minutes', 'appointments_per_slot')"
)->fetchColumn();
$appointmentSlotIndexes = (int)$db->query(
    "SELECT COUNT(DISTINCT INDEX_NAME) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND INDEX_NAME IN (
         'appointments_public_slot_idx', 'clinic_schedules_public_day_idx',
         'appointment_blocks_public_window_idx', 'patients_public_identity_idx'
       )"
)->fetchColumn();
if ($appointmentSlotColumns !== 2 || $appointmentSlotIndexes !== 4) {
    throw new RuntimeException('Configurable appointment slots or their booking indexes are missing.');
}

$specialtyColumns = (int)$db->query(
    "SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND ((TABLE_NAME = 'tenant_memberships' AND COLUMN_NAME = 'clinical_specialty')
         OR (TABLE_NAME = 'appointments' AND COLUMN_NAME IN ('specialty', 'doctor_user_id')))"
)->fetchColumn();
$doctorMembershipForeignKey = (int)$db->query(
    "SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'appointments'
       AND CONSTRAINT_NAME = 'appointments_doctor_membership_fk'
       AND REFERENCED_TABLE_NAME = 'tenant_memberships'"
)->fetchColumn();
if ($specialtyColumns !== 3 || $doctorMembershipForeignKey !== 2) {
    throw new RuntimeException('Appointments must persist specialty assignment and enforce tenant doctor membership.');
}

$prescriptionTables = (int)$db->query(
    "SELECT COUNT(*) FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME IN (
         'tenant_prescription_medicines', 'tenant_prescription_doses',
         'prescriptions', 'prescription_items'
       )"
)->fetchColumn();
$prescriptionIds = (int)$db->query(
    "SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME IN (
         'tenant_prescription_medicines', 'tenant_prescription_doses',
         'prescriptions', 'prescription_items'
       )
       AND COLUMN_NAME = 'id'
       AND DATA_TYPE = 'bigint'
       AND EXTRA LIKE '%auto_increment%'"
)->fetchColumn();
$prescriptionDirectionFields = (int)$db->query(
    "SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'prescription_items'
       AND COLUMN_NAME IN ('frequency', 'duration', 'instructions')"
)->fetchColumn();
$prescriptionTenantConstraints = (int)$db->query(
    "SELECT COUNT(DISTINCT CONSTRAINT_NAME) FROM information_schema.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME IN (
         'tenant_prescription_doses', 'prescriptions', 'prescription_items'
       )
       AND REFERENCED_TABLE_NAME IS NOT NULL
       AND CONSTRAINT_NAME IN (
         'prescription_doses_medicine_tenant_fk',
         'prescriptions_clinic_tenant_fk',
         'prescriptions_patient_tenant_fk',
         'prescriptions_visit_patient_tenant_fk',
         'prescription_items_prescription_tenant_fk',
         'prescription_items_medicine_tenant_fk',
         'prescription_items_dose_medicine_tenant_fk'
       )"
)->fetchColumn();
if ($prescriptionTables !== 4 || $prescriptionIds !== 4 || $prescriptionDirectionFields !== 3 || $prescriptionTenantConstraints !== 7) {
    throw new RuntimeException('Prescription masters, clinical directions, numeric IDs, and tenant-scoped foreign keys must be present.');
}

$publicSiteColumns = (int)$db->query(
    "SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'tenant_public_sites'
       AND COLUMN_NAME IN ('tenant_id', 'path_slug', 'template_key', 'public_profile', 'is_published')"
)->fetchColumn();
$publicPathUnique = (int)$db->query(
    "SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'tenant_public_sites'
       AND COLUMN_NAME = 'path_slug'
       AND NON_UNIQUE = 0"
)->fetchColumn();
$vatsalyaSite = $db->query(
    "SELECT s.path_slug, s.is_published, s.public_profile
     FROM tenant_public_sites s
     JOIN tenants t ON t.id = s.tenant_id
     WHERE t.slug = 'vatsalya'"
)->fetch();
$siteProfile = $vatsalyaSite ? json_decode((string)$vatsalyaSite['public_profile'], true) : null;
if (
    $publicSiteColumns !== 5
    || $publicPathUnique < 1
    || !$vatsalyaSite
    || $vatsalyaSite['path_slug'] !== 'vatsalya'
    || !(bool)$vatsalyaSite['is_published']
    || !is_array($siteProfile)
    || ($siteProfile['brand_name'] ?? null) !== 'Vatsalya'
    || !is_array($siteProfile['services'] ?? null)
) {
    throw new RuntimeException('Published, uniquely routed public-site profiles are missing or incomplete.');
}

echo "Tenant schema constraints passed.\n";
