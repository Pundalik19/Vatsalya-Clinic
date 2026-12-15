<?php
declare(strict_types=1);

$dsn = getenv('MYSQL_TEST_DSN');
$username = getenv('MYSQL_TEST_USER') ?: 'root';
$password = getenv('MYSQL_TEST_PASSWORD') ?: '';
if (!is_string($dsn) || $dsn === '') {
    fwrite(STDERR, "Set MYSQL_TEST_DSN to a freshly migrated Vatsalya database.\n");
    exit(2);
}

$db = new PDO($dsn, $username, $password, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);

$query = $db->prepare(
    'SELECT t.id AS tenant_id, c.id AS clinic_id, c.name, c.address, c.phone,
            c.slot_duration_minutes, c.appointments_per_slot
     FROM tenants t
     JOIN clinics c ON c.tenant_id = t.id
     WHERE t.slug = ? AND c.slug = ?'
);
$query->execute(['vatsalya', 'vatsalya-mapusa']);
$clinic = $query->fetch();
if (
    !$clinic
    || $clinic['name'] !== 'Vatsalya Mother and Child Care Clinic'
    || $clinic['address'] !== 'Office 10, Third Floor, Buildmore Business Park, Ximer, near Navtara, Khorlim, Mapusa, Goa 403507'
    || $clinic['phone'] !== '+91 98344 60085'
    || (int)$clinic['slot_duration_minutes'] !== 30
    || (int)$clinic['appointments_per_slot'] !== 2
) {
    throw new RuntimeException('The Vatsalya tenant, Mapusa clinic, or default appointment settings are incorrect.');
}

$scheduleQuery = $db->prepare(
    'SELECT day_of_week, session_number, opens_at, closes_at, is_active
     FROM clinic_schedules
     WHERE tenant_id = ? AND clinic_id = ?
     ORDER BY day_of_week, session_number'
);
$scheduleQuery->execute([$clinic['tenant_id'], $clinic['clinic_id']]);
$actual = $scheduleQuery->fetchAll();
$expected = [
    [1, 1, '09:30:00', '12:30:00', 1],
    [1, 2, '16:30:00', '19:00:00', 1],
    [2, 1, '10:00:00', '12:30:00', 1],
    [2, 2, '16:30:00', '19:00:00', 1],
    [3, 1, '09:30:00', '12:30:00', 1],
    [3, 2, '16:30:00', '19:00:00', 1],
    [4, 1, '09:30:00', '12:30:00', 1],
    [4, 2, '16:30:00', '19:00:00', 1],
    [5, 1, '09:30:00', '12:30:00', 1],
    [5, 2, '16:30:00', '19:00:00', 1],
    [6, 1, '10:00:00', '12:30:00', 1],
    [6, 2, '17:00:00', '19:00:00', 1],
    [7, 1, '00:00:00', '00:00:00', 0],
    [7, 2, '00:00:00', '00:00:00', 0],
];
$normalized = array_map(
    static fn(array $row): array => [
        (int)$row['day_of_week'],
        (int)$row['session_number'],
        $row['opens_at'],
        $row['closes_at'],
        (int)$row['is_active'],
    ],
    $actual,
);
if ($normalized !== $expected) {
    throw new RuntimeException('The Vatsalya clinic schedule seed does not match the supplied opening hours.');
}

echo "Vatsalya seed and clinic hours passed.\n";
