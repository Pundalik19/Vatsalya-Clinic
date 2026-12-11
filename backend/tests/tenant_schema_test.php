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

echo "Tenant schema constraints passed.\n";
