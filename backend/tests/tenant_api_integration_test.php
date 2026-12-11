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

$ownerId = '80000000-0000-4000-8000-000000000001';
$tenantId = '90000000-0000-4000-8000-000000000001';
$staffId = '90000000-0000-4000-8000-000000000006';
$ownerToken = str_repeat('a', 64);
$staffToken = str_repeat('b', 64);
$testAppointmentStart = new DateTimeImmutable('next monday 10:00', new DateTimeZone('Asia/Kolkata'));

$clinicQuery = $db->prepare('SELECT id FROM clinics WHERE tenant_id = ? AND slug = ?');
$clinicQuery->execute([$tenantId, 'fixture-clinic']);
$clinicId = (string)$clinicQuery->fetchColumn();
if ($clinicId === '') {
    throw new RuntimeException('The tenant clinic fixture is missing.');
}
$fixturePatientQuery = $db->prepare('SELECT id FROM patients WHERE patient_code = ?');
$fixturePatientQuery->execute(['FIXTURE-000001']);
$fixturePatientId = (string)$fixturePatientQuery->fetchColumn();
if ($fixturePatientId === '') {
    throw new RuntimeException('The migrated patient fixture is missing.');
}

$db->prepare('INSERT INTO profiles (user_id, full_name, phone, role) VALUES (?, ?, ?, ?)')
    ->execute([$staffId, 'Integration Receptionist', '+15551230006', 'patient']);
$db->prepare(
    "INSERT INTO tenant_memberships (tenant_id, user_id, role) VALUES (?, ?, 'owner')"
)->execute([$tenantId, $ownerId]);
$db->prepare(
    "INSERT INTO tenant_memberships (tenant_id, user_id, role) VALUES (?, ?, 'receptionist')"
)->execute([$tenantId, $staffId]);
$db->prepare(
    'INSERT INTO patients (tenant_id, patient_code, created_by, full_name, clinic_id)
     VALUES (?, ?, ?, ?, ?)'
)->execute([$tenantId, 'FIXTURE-SECOND-0001', $staffId, 'Second tenant patient', $clinicId]);
$patientId = (string)$db->lastInsertId();
$insertToken = $db->prepare(
    'INSERT INTO api_tokens (token_hash, user_id, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 DAY))'
);
$insertToken->execute([hash('sha256', $ownerToken), $ownerId]);
$insertToken->execute([hash('sha256', $staffToken), $staffId]);
$db->prepare(
    'INSERT INTO tenant_domains (id, tenant_id, hostname, verification_token, is_verified, verified_at)
     VALUES (?, ?, ?, ?, 1, UTC_TIMESTAMP())'
)->execute([
    '90000000-0000-4000-8000-000000000008',
    $tenantId,
    'tenant.integration-test.invalid',
    str_repeat('c', 64),
]);
$db->prepare(
    'INSERT INTO clinic_schedules (tenant_id, clinic_id, day_of_week, session_number, opens_at, closes_at, is_active)
     VALUES (?, ?, ?, 1, ?, ?, 1)'
)->execute([
    $tenantId,
    $clinicId,
    (int)$testAppointmentStart->format('N'),
    '09:00:00',
    '11:00:00',
]);
$db->prepare(
    'INSERT INTO clinic_schedules (tenant_id, clinic_id, day_of_week, session_number, opens_at, closes_at, is_active)
     VALUES (?, ?, ?, 2, ?, ?, 1)'
)->execute([
    $tenantId,
    $clinicId,
    (int)$testAppointmentStart->format('N'),
    '16:00:00',
    '18:00:00',
]);

$configPath = __DIR__ . '/../api/config.php';
if (is_file($configPath)) {
    throw new RuntimeException('Refusing to overwrite an existing API config during integration tests.');
}

$dsnParts = [];
foreach (explode(';', $dsn) as $part) {
    if (str_contains($part, '=')) {
        [$key, $value] = explode('=', $part, 2);
        $dsnParts[$key] = $value;
    }
}
$databaseName = $dsnParts['dbname'] ?? '';
$databaseHost = $dsnParts['host'] ?? '127.0.0.1';
if ($databaseName === '') {
    throw new RuntimeException('The MySQL test DSN must contain a database name.');
}
$config = [
    'database' => [
        'host' => $databaseHost,
        'name' => $databaseName,
        'user' => $username,
        'password' => $password,
        'charset' => 'utf8mb4',
    ],
    'app_key' => 'integration-test-app-key-change-before-production',
    'api_base_url' => 'https://api.integration-test.invalid/index.php',
    'allowed_origins' => [],
    'enabled_legacy_actions' => [],
];
if (file_put_contents($configPath, "<?php\nreturn " . var_export($config, true) . ";\n") === false) {
    throw new RuntimeException('Could not write temporary API integration-test configuration.');
}

$server = null;
$serverPipes = [];
$stdoutPath = tempnam(sys_get_temp_dir(), 'vatsalya-api-out-');
$stderrPath = tempnam(sys_get_temp_dir(), 'vatsalya-api-err-');
if ($stdoutPath === false || $stderrPath === false) {
    @unlink($configPath);
    throw new RuntimeException('Could not allocate temporary API server logs.');
}

try {
    $socket = stream_socket_server('tcp://127.0.0.1:0', $errorCode, $errorMessage);
    if ($socket === false) {
        throw new RuntimeException("Could not allocate an API integration-test port: {$errorMessage}");
    }
    $address = stream_socket_get_name($socket, false);
    fclose($socket);
    if (!is_string($address) || !str_contains($address, ':')) {
        throw new RuntimeException('Could not determine the API integration-test port.');
    }
    $port = (int)substr($address, strrpos($address, ':') + 1);
    $descriptors = [
        0 => ['pipe', 'r'],
        1 => ['file', $stdoutPath, 'a'],
        2 => ['file', $stderrPath, 'a'],
    ];
    $server = proc_open(
        [PHP_BINARY, '-S', "127.0.0.1:{$port}", '-t', __DIR__ . '/../api'],
        $descriptors,
        $serverPipes,
    );
    if (!is_resource($server)) {
        throw new RuntimeException('Could not start the PHP API integration-test server.');
    }
    fclose($serverPipes[0]);

    $baseUrl = "http://127.0.0.1:{$port}/index.php";
    $ready = false;
    for ($attempt = 0; $attempt < 50; $attempt++) {
        $context = stream_context_create(['http' => ['timeout' => 1]]);
        $response = @file_get_contents($baseUrl . '?action=health', false, $context);
        if ($response !== false) {
            $ready = true;
            break;
        }
        usleep(100000);
    }
    if (!$ready) {
        $serverOutput = file_get_contents($stderrPath) ?: '';
        throw new RuntimeException("The API test server did not start. {$serverOutput}");
    }

    $request = static function (
        string $action,
        string $method,
        string $token,
        string $selectedTenant,
        array $params = [],
        ?array $body = null,
    ) use ($baseUrl): array {
        $query = http_build_query(['action' => $action, ...$params]);
        $headers = [
            'Authorization: Bearer ' . $token,
            'X-Tenant-ID: ' . $selectedTenant,
            'Origin: https://tenant.integration-test.invalid',
            'Accept: application/json',
        ];
        $options = [
            'method' => $method,
            'header' => implode("\r\n", $headers),
            'ignore_errors' => true,
            'timeout' => 5,
        ];
        if ($body !== null) {
            $headers[] = 'Content-Type: application/json';
            $options['header'] = implode("\r\n", $headers);
            $options['content'] = json_encode($body, JSON_THROW_ON_ERROR);
        }
        $context = stream_context_create(['http' => $options]);
        $responseBody = file_get_contents($baseUrl . '?' . $query, false, $context);
        $statusLine = $http_response_header[0] ?? '';
        if (!preg_match('/\s(\d{3})\s/', $statusLine, $matches)) {
            throw new RuntimeException('The API response did not contain an HTTP status.');
        }
        $decoded = json_decode((string)$responseBody, true);
        if (!is_array($decoded)) {
            throw new RuntimeException('The API returned an invalid JSON response.');
        }
        return [(int)$matches[1], $decoded];
    };

    $assertStatus = static function (array $response, int $expected, string $case): array {
        if ($response[0] !== $expected) {
            $details = json_encode($response[1], JSON_UNESCAPED_SLASHES);
            throw new RuntimeException(
                "{$case}: expected HTTP {$expected}, received HTTP {$response[0]}. Response: {$details}"
            );
        }
        return $response[1];
    };

    $assertStatus(
        $request('mt-module', 'GET', $ownerToken, '80000000-0000-4000-8000-000000000010', ['module' => 'patients']),
        403,
        'A tenant owner cannot select another tenant without a membership',
    );
    $assertStatus(
        $request(
            'mt-module',
            'GET',
            $staffToken,
            '80000000-0000-4000-8000-000000000010',
            ['module' => 'patients'],
        ),
        403,
        'A receptionist cannot select a tenant without a membership',
    );
    $patientList = $assertStatus(
        $request('mt-module', 'GET', $staffToken, $tenantId, ['module' => 'patients']),
        200,
        'A receptionist can view patients in their own tenant',
    );
    if (
        count($patientList['patients'] ?? []) !== 1
        || ($patientList['patients'][0]['id'] ?? null) !== $patientId
    ) {
        throw new RuntimeException('The tenant patient list returned records outside the receptionist’s clinic.');
    }
    $clinicSchedules = $assertStatus(
        $request('tenant-clinic-schedules', 'GET', $ownerToken, $tenantId),
        200,
        'The tenant owner can load schedules for clinics in their workspace',
    );
    if (
        count($clinicSchedules['clinics'] ?? []) !== 1
        || ($clinicSchedules['clinics'][0]['slug'] ?? null) !== 'fixture-clinic'
    ) {
        throw new RuntimeException('The clinic schedule list returned missing or cross-tenant clinics.');
    }
    $weekSchedules = [];
    foreach (range(1, 7) as $day) {
        foreach ([1, 2] as $session) {
            $active = $day === (int)$testAppointmentStart->format('N');
            $open = $session === 1 ? '09:15' : '16:15';
            $close = $session === 1 ? '11:15' : '18:15';
            $weekSchedules[] = [
                'day_of_week' => $day,
                'session_number' => $session,
                'opens_at' => $active ? $open : '00:00',
                'closes_at' => $active ? $close : '00:00',
                'is_active' => $active,
            ];
        }
    }
    $assertStatus(
        $request('tenant-clinic-schedules', 'PUT', $staffToken, $tenantId, [], [
            'clinic_slug' => 'fixture-clinic',
            'schedules' => $weekSchedules,
        ]),
        403,
        'Receptionists cannot change clinic booking schedules',
    );
    $invalidSchedules = $weekSchedules;
    $activeSession = ((int)$testAppointmentStart->format('N') - 1) * 2;
    $invalidSchedules[$activeSession]['opens_at'] = '11:00';
    $invalidSchedules[$activeSession]['closes_at'] = '09:00';
    $assertStatus(
        $request('tenant-clinic-schedules', 'PUT', $ownerToken, $tenantId, [], [
            'clinic_slug' => 'fixture-clinic',
            'schedules' => $invalidSchedules,
        ]),
        400,
        'The tenant API rejects invalid clinic hours',
    );
    $assertStatus(
        $request('tenant-clinic-schedules', 'PUT', $ownerToken, $tenantId, [], [
            'clinic_slug' => 'fixture-clinic',
            'schedules' => $weekSchedules,
        ]),
        200,
        'The tenant owner can atomically replace their clinic schedule',
    );
    $scheduleAudit = $db->prepare(
        "SELECT COUNT(*) FROM tenant_audit_logs
         WHERE tenant_id = ? AND actor_id = ? AND action = 'clinic.schedule_updated'"
    );
    $scheduleAudit->execute([$tenantId, $ownerId]);
    if ((int)$scheduleAudit->fetchColumn() !== 1) {
        throw new RuntimeException('Clinic schedule changes were not recorded in the tenant audit log.');
    }
    $publicContext = $assertStatus(
        $request('tenant-context', 'GET', '', $tenantId),
        200,
        'A verified clinic domain resolves its tenant website',
    );
    if (
        ($publicContext['tenant']['id'] ?? null) !== $tenantId
        || count($publicContext['clinics'] ?? []) !== 1
        || (string)($publicContext['clinics'][0]['id'] ?? '') !== $clinicId
    ) {
        throw new RuntimeException('The clinic domain returned missing or cross-tenant public clinic data.');
    }
    $availableSlots = $assertStatus(
        $request(
            'public-appointment-slots',
            'GET',
            '',
            $tenantId,
            ['clinic' => 'fixture-clinic', 'date' => $testAppointmentStart->format('Y-m-d')],
        ),
        200,
        'A verified clinic domain lists only its scheduled appointment times',
    );
    $bookableSlot = $availableSlots['slots'][0] ?? null;
    if (
        !is_array($bookableSlot)
        || ($bookableSlot['available'] ?? 0) < 1
        || ($bookableSlot['start'] ?? null) !== '9:30 AM'
    ) {
        throw new RuntimeException('The clinic did not return the expected available appointment slot.');
    }
    if (!in_array('4:30 PM', array_column($availableSlots['slots'] ?? [], 'start'), true)) {
        throw new RuntimeException('The clinic did not return availability from its second daily session.');
    }
    $bookingBody = [
        'clinic_slug' => 'fixture-clinic',
        'service_type' => 'OPD',
        'appointment_at' => (new DateTimeImmutable(
            (string)$bookableSlot['appointment_at'],
            new DateTimeZone('UTC'),
        ))->format('Y-m-d\TH:i:s\Z'),
        'patient_name' => 'Public Booking Patient',
        'phone' => '5551230008',
        'email' => 'booking@example.invalid',
        'relationship' => 'self',
        'consent' => true,
    ];
    $publicBooking = $assertStatus(
        $request(
            'public-appointment-booking',
            'POST',
            '',
            $tenantId,
            [],
            $bookingBody,
        ),
        201,
        'Public booking creates a tenant-scoped appointment with consent',
    );
    $bookingRecord = $db->prepare(
        'SELECT a.tenant_id, a.created_by, a.public_booking_consent_at, p.tenant_id AS patient_tenant_id
         FROM appointments a JOIN patients p ON p.id = a.patient_id AND p.tenant_id = a.tenant_id
         WHERE a.id = ?'
    );
    $bookingRecord->execute([$publicBooking['id'] ?? '']);
    $bookingData = $bookingRecord->fetch();
    if (
        !$bookingData
        || $bookingData['tenant_id'] !== $tenantId
        || $bookingData['patient_tenant_id'] !== $tenantId
        || $bookingData['created_by'] !== null
        || !$bookingData['public_booking_consent_at']
    ) {
        throw new RuntimeException('The public booking is missing tenant ownership or recorded consent.');
    }
    $publicEvent = $db->prepare(
        "SELECT COUNT(*) FROM tenant_public_events
         WHERE tenant_id = ? AND action = 'appointment.booked' AND resource_id = ?"
    );
    $publicEvent->execute([$tenantId, $publicBooking['id']]);
    if ((int)$publicEvent->fetchColumn() !== 1) {
        throw new RuntimeException('The public booking was not recorded in the tenant public-event audit log.');
    }
    $invalidDateBooking = $bookingBody;
    $invalidDateBooking['appointment_at'] = '2026-02-31T09:00:00Z';
    $assertStatus(
        $request('public-appointment-booking', 'POST', '', $tenantId, [], $invalidDateBooking),
        400,
        'Public booking rejects invalid calendar dates',
    );
    for ($attempt = 0; $attempt < 3; $attempt++) {
        $assertStatus(
            $request('public-appointment-booking', 'POST', '', $tenantId, [], []),
            400,
            'Malformed public bookings are rejected',
        );
    }
    $assertStatus(
        $request('public-appointment-booking', 'POST', '', $tenantId, [], []),
        429,
        'Public booking requests are rate limited',
    );
    $assertStatus(
        $request('mt-module', 'GET', $staffToken, $tenantId, ['module' => 'expenses']),
        403,
        'A receptionist cannot view expenses without permission',
    );
    $assertStatus(
        $request(
            'mt-module',
            'GET',
            $staffToken,
            $tenantId,
            ['module' => 'patients', 'id' => $fixturePatientId],
        ),
        404,
        'A receptionist cannot read another tenant’s patient by ID',
    );
    $assertStatus(
        $request(
            'mt-module',
            'POST',
            $staffToken,
            $tenantId,
            ['module' => 'patients'],
            ['full_name' => 'Created by receptionist', 'phone' => '0000000000'],
        ),
        201,
        'A receptionist can create a patient in their tenant',
    );

    $audit = $db->prepare(
        "SELECT COUNT(*) FROM tenant_audit_logs
         WHERE tenant_id = ? AND actor_id = ? AND action = 'patient.created'"
    );
    $audit->execute([$tenantId, $staffId]);
    if ((int)$audit->fetchColumn() !== 1) {
        throw new RuntimeException('The patient creation was not recorded with its tenant and actor.');
    }

    $assertStatus(
        $request('reports', 'GET', $ownerToken, '80000000-0000-4000-8000-000000000010'),
        503,
        'Legacy clinical routes remain disabled by default',
    );
} finally {
    if (is_resource($server)) {
        proc_terminate($server);
        proc_close($server);
    }
    @unlink($configPath);
    @unlink($stdoutPath);
    @unlink($stderrPath);
}

echo "Tenant API integration checks passed.\n";
