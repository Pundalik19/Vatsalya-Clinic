<?php
declare(strict_types=1);

$dsn = getenv('MYSQL_TEST_DSN');
$username = getenv('MYSQL_TEST_USER') ?: 'root';
$password = getenv('MYSQL_TEST_PASSWORD') ?: '';
if (!is_string($dsn) || $dsn === '') {
    fwrite(STDERR, "Set MYSQL_TEST_DSN to a migrated Dr Tanvi test database.\n");
    exit(2);
}

$db = new PDO($dsn, $username, $password, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);

$tenant = $db->query(
    "SELECT id, slug, name FROM tenants WHERE slug = 'dr-tanvis-eye-care' LIMIT 1"
)->fetch();
if (!$tenant || $tenant['name'] !== 'DR.TANVIS_EYECARE') {
    throw new RuntimeException('The dedicated Dr Tanvi tenant seed is missing or incorrectly named.');
}

$clinics = $db->prepare(
    'SELECT slug, name, address, phone FROM clinics WHERE tenant_id = ? ORDER BY slug'
);
$clinics->execute([$tenant['id']]);
$clinicRows = $clinics->fetchAll();
$clinicBySlug = [];
foreach ($clinicRows as $clinic) {
    $clinicBySlug[$clinic['slug']] = $clinic;
}
if (
    count($clinicRows) !== 2
    || ($clinicBySlug['dr-tanvi-panaji']['phone'] ?? null) !== '+91 75887 66467'
    || ($clinicBySlug['healthway-hospital']['phone'] ?? null) !== '+91 96372 26467'
) {
    throw new RuntimeException('The Dr Tanvi seed must contain both clinic locations and their contact details.');
}

$scheduleQuery = $db->prepare(
    'SELECT c.slug, s.day_of_week, s.opens_at, s.closes_at
     FROM clinic_schedules s
     JOIN clinics c ON c.id = s.clinic_id AND c.tenant_id = s.tenant_id
     WHERE s.tenant_id = ? AND s.is_active = 1
     ORDER BY c.slug, s.day_of_week, s.session_number'
);
$scheduleQuery->execute([$tenant['id']]);
$schedules = $scheduleQuery->fetchAll();
$scheduleSummary = [];
foreach ($schedules as $schedule) {
    $scheduleSummary[] = [
        $schedule['slug'],
        (int)$schedule['day_of_week'],
        substr((string)$schedule['opens_at'], 0, 5),
        substr((string)$schedule['closes_at'], 0, 5),
    ];
}
$expectedSchedules = [
    ['dr-tanvi-panaji', 1, '15:00', '18:30'],
    ['dr-tanvi-panaji', 2, '10:00', '13:00'],
    ['dr-tanvi-panaji', 2, '15:00', '18:30'],
    ['dr-tanvi-panaji', 3, '15:00', '18:30'],
    ['dr-tanvi-panaji', 4, '10:00', '13:00'],
    ['dr-tanvi-panaji', 4, '15:00', '18:30'],
    ['dr-tanvi-panaji', 5, '15:00', '18:30'],
    ['dr-tanvi-panaji', 6, '10:00', '13:00'],
    ['dr-tanvi-panaji', 6, '15:00', '18:30'],
    ['healthway-hospital', 1, '10:00', '13:00'],
    ['healthway-hospital', 3, '10:00', '13:00'],
    ['healthway-hospital', 5, '10:00', '13:00'],
];
if ($scheduleSummary !== $expectedSchedules) {
    throw new RuntimeException('The Dr Tanvi clinic schedules do not match the two-location appointment profile.');
}

$specialtyColumn = $db->query(
    "SHOW COLUMNS FROM tenant_memberships LIKE 'clinical_specialty'"
)->fetch();
if (!$specialtyColumn || !str_contains((string)$specialtyColumn['Type'], 'ophthalmologist')) {
    throw new RuntimeException('The tenant membership specialty enum does not support ophthalmologists.');
}

$ownerCount = $db->prepare(
    "SELECT COUNT(*) FROM tenant_memberships WHERE tenant_id = ? AND role = 'owner'"
);
$ownerCount->execute([$tenant['id']]);
if ((int)$ownerCount->fetchColumn() !== 0) {
    throw new RuntimeException('A Dr Tanvi owner must be provisioned privately, not seeded for public access.');
}

$siteQuery = $db->prepare(
    'SELECT path_slug, template_key, public_profile, is_published
     FROM tenant_public_sites
     WHERE tenant_id = ?'
);
$siteQuery->execute([$tenant['id']]);
$site = $siteQuery->fetch();
$siteProfile = $site ? json_decode((string)$site['public_profile'], true) : null;
if (
    !$site
    || $site['path_slug'] !== 'drtanvi'
    || $site['template_key'] !== 'ophthalmology'
    || !(bool)$site['is_published']
    || !is_array($siteProfile)
    || ($siteProfile['doctor_name'] ?? null) !== 'Dr. Tanvi Poy Raiturkar'
) {
    throw new RuntimeException('The Dr Tanvi seed must publish its own path-based ophthalmology website.');
}

fwrite(STDOUT, "Dr Tanvi dedicated database seed passed.\n");
