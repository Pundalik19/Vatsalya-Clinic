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
$doctorId = '90000000-0000-4000-8000-000000000007';
$ownerToken = str_repeat('a', 64);
$staffToken = str_repeat('b', 64);
$doctorToken = str_repeat('d', 64);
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
$db->prepare('INSERT INTO profiles (user_id, full_name, phone, role) VALUES (?, ?, ?, ?)')
    ->execute([$doctorId, 'Integration Paediatrician', '+15551230007', 'doctor']);
$db->prepare(
    "INSERT INTO tenant_memberships (tenant_id, user_id, role) VALUES (?, ?, 'owner')"
)->execute([$tenantId, $ownerId]);
$db->prepare(
    "INSERT INTO tenant_memberships (tenant_id, user_id, role) VALUES (?, ?, 'receptionist')"
)->execute([$tenantId, $staffId]);
$db->prepare(
    "INSERT INTO tenant_memberships (tenant_id, user_id, role, clinical_specialty) VALUES (?, ?, 'doctor', 'pediatrician')"
)->execute([$tenantId, $doctorId]);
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
$insertToken->execute([hash('sha256', $doctorToken), $doctorId]);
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
$siteProfile = [
    'brand_name' => 'Fixture Clinic',
    'brand_caption' => 'INTEGRATION TEST',
    'clinic_name' => 'Fixture Clinic',
    'headline' => 'A fixture site for integration tests.',
    'description' => 'Public path routing fixture.',
    'specialties' => [['value' => 'pediatrician', 'label' => 'Paediatrics']],
    'services' => [['value' => 'OPD', 'label' => 'Consultation']],
    'internal_secret' => 'must-not-leak',
];
$db->prepare(
    'INSERT INTO tenant_public_sites (tenant_id, path_slug, template_key, public_profile, is_published)
     VALUES (?, ?, ?, ?, 1)'
)->execute([
    $tenantId,
    'fixtureclinic',
    'clinic',
    json_encode($siteProfile, JSON_THROW_ON_ERROR),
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
        string $origin = 'https://tenant.integration-test.invalid',
        ?string $preflightMethod = null,
    ) use ($baseUrl): array {
        $query = http_build_query(['action' => $action, ...$params]);
        $headers = [
            'Authorization: Bearer ' . $token,
            'X-Tenant-ID: ' . $selectedTenant,
            'Accept: application/json',
        ];
        if ($origin !== '') {
            $headers[] = 'Origin: ' . $origin;
        }
        if (strtoupper($method) === 'OPTIONS' && $preflightMethod !== null) {
            $headers[] = 'Access-Control-Request-Method: ' . strtoupper($preflightMethod);
            $headers[] = 'Access-Control-Request-Headers: content-type';
        }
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
        if ((int)$matches[1] === 204) {
            return [204, []];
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
            'tenant-create',
            'POST',
            $ownerToken,
            $tenantId,
            [],
            [
                'name' => 'Unapproved public workspace',
                'slug' => 'unapproved-public-workspace',
                'clinic_name' => 'Unapproved clinic',
                'address' => 'Test address',
                'phone' => '5551230000',
            ],
        ),
        403,
        'An authenticated user cannot grant themselves owner access by creating a workspace',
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
    $appointment = $assertStatus(
        $request(
            'mt-module',
            'POST',
            $ownerToken,
            $tenantId,
            ['module' => 'appointments'],
            [
                'clinic_id' => $clinicId,
                'patient_id' => $patientId,
                'appointment_at' => $testAppointmentStart->format('Y-m-d H:i:s'),
                'service_type' => 'OPD',
                'specialty' => 'pediatrician',
                'doctor_user_id' => $doctorId,
            ],
        ),
        201,
        'The owner can create an appointment with an active specialty doctor',
    );
    $appointmentList = $assertStatus(
        $request(
            'mt-module',
            'GET',
            $ownerToken,
            $tenantId,
            [
                'module' => 'appointments',
                'from' => $testAppointmentStart->format('Y-m-d'),
                'to' => $testAppointmentStart->format('Y-m-d'),
                'clinic_id' => $clinicId,
            ],
        ),
        200,
        'Appointment date and clinic filters return tenant-scoped appointments',
    );
    if (
        count($appointmentList['appointments'] ?? []) !== 1
        || (string)($appointmentList['appointments'][0]['id'] ?? '') !== (string)($appointment['id'] ?? '')
        || ($appointmentList['appointments'][0]['doctor_name'] ?? null) !== 'Integration Paediatrician'
        || ($appointmentList['appointments'][0]['specialty'] ?? null) !== 'pediatrician'
    ) {
        throw new RuntimeException('The filtered appointment list is missing its specialty doctor or appointment.');
    }
    $assertStatus(
        $request(
            'mt-module',
            'GET',
            $ownerToken,
            $tenantId,
            ['module' => 'appointments', 'from' => '2026-02-31', 'to' => '2026-02-31'],
        ),
        400,
        'Invalid appointment reporting dates are rejected',
    );
    $assertStatus(
        $request(
            'mt-module',
            'GET',
            $ownerToken,
            $tenantId,
            ['module' => 'appointments', 'from' => '2026-02-31'],
        ),
        400,
        'Invalid one-sided appointment date filters are rejected',
    );
    $assertStatus(
        $request(
            'mt-module',
            'GET',
            $ownerToken,
            $tenantId,
            ['module' => 'appointments', 'clinic_id' => $clinicId . ' OR 1=1'],
        ),
        404,
        'Appointment clinic filters do not accept SQL fragments',
    );
    $inlineAppointmentAt = $testAppointmentStart->modify('+30 minutes');
    $inlineAppointment = $assertStatus(
        $request(
            'mt-module',
            'POST',
            $ownerToken,
            $tenantId,
            ['module' => 'appointments'],
            [
                'clinic_id' => $clinicId,
                'patient_name' => 'Inline registration patient',
                'patient_phone' => '5551230008',
                'patient_email' => 'inline.patient@example.invalid',
                'patient_date_of_birth' => '2015-03-04',
                'appointment_at' => $inlineAppointmentAt->format('Y-m-d H:i:s'),
                'service_type' => 'OPD',
                'specialty' => 'pediatrician',
                'doctor_user_id' => $doctorId,
            ],
        ),
        201,
        'The owner can create a patient and appointment together',
    );
    $inlinePatientQuery = $db->prepare('SELECT full_name, phone, email, date_of_birth FROM patients WHERE id = ? AND tenant_id = ?');
    $inlinePatientQuery->execute([$inlineAppointment['patient_id'] ?? '', $tenantId]);
    $inlinePatient = $inlinePatientQuery->fetch();
    if (
        !$inlinePatient
        || $inlinePatient['full_name'] !== 'Inline registration patient'
        || $inlinePatient['phone'] !== '5551230008'
        || $inlinePatient['email'] !== 'inline.patient@example.invalid'
        || $inlinePatient['date_of_birth'] !== '2015-03-04'
        || !str_starts_with((string)($inlineAppointment['patient_code'] ?? ''), 'PT-')
    ) {
        throw new RuntimeException('Inline appointment registration did not persist its patient details and display code.');
    }
    $history = $assertStatus(
        $request(
            'mt-patient-history',
            'GET',
            $ownerToken,
            $tenantId,
            ['id' => $patientId],
        ),
        200,
        'The owner can load patient history from the selected tenant',
    );
    if (
        (string)($history['patient']['id'] ?? '') !== $patientId
        || !is_array($history['records'] ?? null)
    ) {
        throw new RuntimeException('The tenant patient history response is missing its patient or visit records.');
    }
    $assertStatus(
        $request('mt-case-types', 'GET', $ownerToken, $tenantId),
        200,
        'The owner can load visit categories through the tenant API',
    );
    $revenue = $assertStatus(
        $request(
            'mt-module',
            'POST',
            $ownerToken,
            $tenantId,
            ['module' => 'revenue'],
            [
                'clinic_id' => $clinicId,
                'patient_id' => $patientId,
                'gross_amount' => 500,
                'discount_amount' => 50,
                'amount_paid' => 150,
                'payment_mode' => 'cash',
                'description' => 'Integration test consultation',
            ],
        ),
        201,
        'The owner can record a partially paid bill',
    );
    $invoice = $assertStatus(
        $request('mt-invoice', 'GET', $ownerToken, $tenantId, ['id' => (string)$revenue['id']]),
        200,
        'The owner can read a bill from the same tenant',
    );
    if (
        ($invoice['invoice']['patients']['patient_code'] ?? null) !== 'FIXTURE-SECOND-0001'
        || (float)($invoice['invoice']['balance_amount'] ?? 0) !== 300.0
    ) {
        throw new RuntimeException('The tenant bill response is missing its patient details or calculated balance.');
    }
    $today = (new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata')))->format('Y-m-d');
    $revenueReport = $assertStatus(
        $request(
            'mt-module',
            'GET',
            $ownerToken,
            $tenantId,
            [
                'module' => 'revenue',
                'from' => $today,
                'to' => $today,
                'clinic_id' => $clinicId,
                'payment_status' => 'pending',
            ],
        ),
        200,
        'The revenue report filters by clinic, date, and pending status',
    );
    if (
        count($revenueReport['revenue'] ?? []) !== 1
        || (float)($revenueReport['financial_summary']['billed_total'] ?? 0) !== 450.0
        || (float)($revenueReport['financial_summary']['collected_total'] ?? 0) !== 150.0
        || (float)($revenueReport['financial_summary']['pending_balance'] ?? 0) !== 300.0
        || (int)($revenueReport['financial_summary']['pending_cases'] ?? 0) !== 1
    ) {
        throw new RuntimeException('The filtered revenue report returned incorrect collection or balance totals.');
    }
    $clinicReport = $assertStatus(
        $request(
            'mt-clinic-reports',
            'GET',
            $ownerToken,
            $tenantId,
            ['start_date' => $testAppointmentStart->format('Y-m-d'), 'end_date' => $testAppointmentStart->format('Y-m-d')],
        ),
        200,
        'The owner can load tenant-scoped doctor and service reports',
    );
    if (
        !is_array($clinicReport['appointment_reports']['by_doctor'] ?? null)
        || !is_array($clinicReport['appointment_reports']['by_service'] ?? null)
        || !in_array('Integration Paediatrician', array_column($clinicReport['appointment_reports']['by_doctor'], 'doctor_name'), true)
        || !in_array('OPD', array_column($clinicReport['appointment_reports']['by_service'], 'service_type'), true)
    ) {
        throw new RuntimeException('The clinic report is missing doctor-wise or service-wise appointment summaries.');
    }
    $assertStatus(
        $request(
            'mt-clinic-reports',
            'GET',
            $staffToken,
            $tenantId,
            ['start_date' => $testAppointmentStart->format('Y-m-d'), 'end_date' => $testAppointmentStart->format('Y-m-d')],
        ),
        403,
        'Receptionists without report rights cannot load sensitive clinic reports',
    );
    $assertStatus(
        $request(
            'mt-clinic-reports',
            'GET',
            $ownerToken,
            $tenantId,
            ['start_date' => '2026-02-31', 'end_date' => '2026-02-31'],
        ),
        400,
        'Clinic reports reject invalid dates',
    );
    $doctorReport = $assertStatus(
        $request(
            'mt-clinic-reports',
            'GET',
            $doctorToken,
            $tenantId,
            ['start_date' => $testAppointmentStart->format('Y-m-d'), 'end_date' => $testAppointmentStart->format('Y-m-d')],
        ),
        200,
        'Doctors with their default report and finance rights can load clinic reports',
    );
    if (!is_array($doctorReport['appointment_reports']['by_doctor'] ?? null)) {
        throw new RuntimeException('The doctor report response is missing doctor-wise data.');
    }
    $reportAudit = $db->prepare(
        "SELECT COUNT(*) FROM tenant_audit_logs
         WHERE tenant_id = ? AND action = 'report.viewed' AND resource_type = 'clinic_report'"
    );
    $reportAudit->execute([$tenantId]);
    if ((int)$reportAudit->fetchColumn() < 1) {
        throw new RuntimeException('Clinic report views were not recorded in the tenant audit log.');
    }
    $assertStatus(
        $request(
            'mt-module',
            'GET',
            $ownerToken,
            $tenantId,
            ['module' => 'revenue', 'payment_status' => "pending' OR 1=1 --"],
        ),
        400,
        'The revenue status filter rejects SQL fragments',
    );
    $ownerDashboard = $assertStatus(
        $request('mt-dashboard', 'GET', $ownerToken, $tenantId),
        200,
        'The owner dashboard returns module access',
    );
    $staffDashboard = $assertStatus(
        $request('mt-dashboard', 'GET', $staffToken, $tenantId),
        200,
        'The receptionist dashboard returns assigned access',
    );
    $teamMembers = $assertStatus(
        $request('tenant-members', 'GET', $ownerToken, $tenantId),
        200,
        'The owner can load the clinic member list',
    );
    $ownerDisplayId = null;
    $staffDisplayId = null;
    foreach ($teamMembers['members'] ?? [] as $member) {
        if (($member['user_id'] ?? null) === $ownerId) $ownerDisplayId = $member['id'] ?? null;
        if (($member['user_id'] ?? null) === $staffId) $staffDisplayId = $member['id'] ?? null;
    }
    if (
        ($ownerDashboard['permissions']['appointments']['delete'] ?? false) !== true
        || ($ownerDashboard['permissions']['prescriptions']['view'] ?? false) !== true
        || ($ownerDashboard['sharedPermissions']['audit.view'] ?? false) !== true
        || ($staffDashboard['permissions']['patients']['create'] ?? false) !== true
        || ($staffDashboard['permissions']['prescriptions']['view'] ?? true) !== false
        || ($staffDashboard['permissions']['expenses']['view'] ?? true) !== false
        || ($staffDashboard['sharedPermissions']['clinics.view'] ?? false) !== true
        || !is_numeric($ownerDashboard['financialTotals']['revenueCollected'] ?? null)
        || !is_numeric($ownerDashboard['financialTotals']['billedTotal'] ?? null)
        || !is_numeric($ownerDashboard['financialTotals']['pendingBalance'] ?? null)
        || !is_numeric($ownerDashboard['financialTotals']['pendingCases'] ?? null)
        || !is_numeric($ownerDashboard['financialTotals']['expensesTotal'] ?? null)
        || !is_numeric($ownerDashboard['overview']['appointmentsToday'] ?? null)
        || !is_numeric($ownerDashboard['overview']['pendingCaseCount'] ?? null)
        || !is_numeric($ownerDashboard['overview']['upcomingSeminars'] ?? null)
        || !is_numeric($ownerDashboard['overview']['revenueThisMonth'] ?? null)
        || !is_numeric($ownerDashboard['overview']['expensesThisMonth'] ?? null)
        || !is_array($ownerDashboard['upcomingAppointments'] ?? null)
        || !is_numeric($staffDashboard['overview']['appointmentsToday'] ?? null)
        || !is_array($staffDashboard['upcomingAppointments'] ?? null)
        || !array_key_exists('revenueCollected', $staffDashboard['financialTotals'] ?? [])
        || $staffDashboard['financialTotals']['revenueCollected'] !== null
        || $staffDashboard['financialTotals']['pendingBalance'] !== null
        || $staffDashboard['financialTotals']['expensesTotal'] !== null
        || $staffDashboard['overview']['pendingCaseCount'] !== null
        || $staffDashboard['overview']['revenueThisMonth'] !== null
        || $staffDashboard['overview']['expensesThisMonth'] !== null
        || !is_numeric($ownerDisplayId)
        || !is_numeric($staffDisplayId)
        || (string)$ownerDisplayId === (string)$staffDisplayId
    ) {
        throw new RuntimeException('The dashboard returned incorrect permissions or numeric profile display IDs.');
    }
    $assertStatus(
        $request('mt-prescription-catalog', 'GET', $staffToken, $tenantId),
        403,
        'Receptionists cannot view the prescription master without permission',
    );
    $createdMember = $assertStatus(
        $request(
            'tenant-members',
            'POST',
            $ownerToken,
            $tenantId,
            [],
            [
                'phone' => '5551230009',
                'full_name' => 'Integration New Receptionist',
                'password' => 'Integration-Password-904',
                'role' => 'receptionist',
                'clinical_specialty' => null,
            ],
        ),
        201,
        'An owner can create a staff account and membership together',
    );
    if (($createdMember['created_account'] ?? false) !== true) {
        throw new RuntimeException('Direct staff creation did not report a newly created account.');
    }
    $newStaffQuery = $db->prepare('SELECT user_id, password_hash FROM profiles WHERE phone = ?');
    $newStaffQuery->execute(['+915551230009']);
    $newStaff = $newStaffQuery->fetch();
    if (!$newStaff || !password_verify('Integration-Password-904', (string)$newStaff['password_hash'])) {
        throw new RuntimeException('The newly created staff account does not contain a valid password hash.');
    }
    $newStaffToken = str_repeat('d', 64);
    $otherStaffToken = str_repeat('e', 64);
    $insertToken->execute([hash('sha256', $newStaffToken), $newStaff['user_id']]);
    $insertToken->execute([hash('sha256', $otherStaffToken), $newStaff['user_id']]);
    $assertStatus(
        $request(
            'change-password',
            'POST',
            $newStaffToken,
            $tenantId,
            [],
            [
                'current_password' => 'Integration-Password-904',
                'new_password' => 'Updated-Password-905',
            ],
        ),
        200,
        'Staff can change their password after verifying the current password',
    );
    $updatedStaffQuery = $db->prepare('SELECT password_hash FROM profiles WHERE user_id = ?');
    $updatedStaffQuery->execute([$newStaff['user_id']]);
    $remainingSessionCount = $db->prepare('SELECT COUNT(*) FROM api_tokens WHERE user_id = ?');
    $remainingSessionCount->execute([$newStaff['user_id']]);
    if (
        !password_verify('Updated-Password-905', (string)$updatedStaffQuery->fetchColumn())
        || (int)$remainingSessionCount->fetchColumn() !== 1
    ) {
        throw new RuntimeException('Password change failed to update the hash or revoke other active sessions.');
    }

    $assertStatus(
        $request(
            'mt-prescription-medicines',
            'POST',
            $doctorToken,
            $tenantId,
            [],
            ['name' => 'Doctor master permission test', 'strength' => '', 'dosage_form' => ''],
        ),
        403,
        'Doctors cannot change the medicine master until an administrator grants its dedicated right',
    );
    $assertStatus(
        $request(
            'tenant-member-permissions',
            'PUT',
            $ownerToken,
            $tenantId,
            ['user_id' => $doctorId],
            ['permissions' => ['prescriptions.master.manage' => true]],
        ),
        200,
        'The owner can grant the dedicated prescription master right',
    );
    $doctorMedicine = $assertStatus(
        $request(
            'mt-prescription-medicines',
            'POST',
            $doctorToken,
            $tenantId,
            [],
            ['name' => 'Doctor approved master medicine', 'strength' => 'test-only', 'dosage_form' => 'test form'],
        ),
        201,
        'A doctor with the dedicated master right can add a clinic medicine',
    );
    $doctorDose = $assertStatus(
        $request(
            'mt-prescription-doses',
            'POST',
            $doctorToken,
            $tenantId,
            [],
            ['medicine_id' => $doctorMedicine['id'], 'dose_label' => 'Doctor approved dose option'],
        ),
        201,
        'A doctor with the dedicated master right can add a clinic dose option',
    );
    $doseCatalog = $assertStatus(
        $request('mt-prescription-catalog', 'GET', $doctorToken, $tenantId),
        200,
        'The clinic prescription dropdown catalog includes approved dose options',
    );
    $hasDoctorDose = false;
    foreach ($doseCatalog['medicines'] ?? [] as $catalogMedicine) {
        if ((string)($catalogMedicine['id'] ?? '') !== (string)$doctorMedicine['id']) continue;
        foreach ($catalogMedicine['doses'] ?? [] as $catalogDose) {
            if ((string)($catalogDose['id'] ?? '') === (string)$doctorDose['id']) $hasDoctorDose = true;
        }
    }
    if (!$hasDoctorDose) {
        throw new RuntimeException('The doctor-approved dose option is missing from the prescription dropdown catalog.');
    }
    $medicine = $assertStatus(
        $request(
            'mt-prescription-medicines',
            'POST',
            $ownerToken,
            $tenantId,
            [],
            ['name' => 'Integration catalog medicine', 'strength' => 'test-only', 'dosage_form' => 'test form'],
        ),
        201,
        'A clinician-authorised account can add a clinic medicine master item',
    );
    $dose = $assertStatus(
        $request(
            'mt-prescription-doses',
            'POST',
            $ownerToken,
            $tenantId,
            [],
            ['medicine_id' => $medicine['id'], 'dose_label' => 'Integration test dose option'],
        ),
        201,
        'A clinician-authorised account can add a master dose option',
    );
    $template = $assertStatus(
        $request(
            'mt-prescription-templates',
            'POST',
            $ownerToken,
            $tenantId,
            [],
            [
                'name' => 'Integration test template',
                'diagnosis' => 'Test-only assessment',
                'notes' => 'Review before use.',
                'items' => [[
                    'medicine_id' => $medicine['id'],
                    'dose_id' => $dose['id'],
                    'frequency' => 'Test-only frequency',
                    'duration' => 'Test-only duration',
                    'instructions' => 'Test-only directions',
                ]],
            ],
        ),
        201,
        'An authorised account can create a tenant-scoped prescription template',
    );
    $templateList = $assertStatus(
        $request('mt-prescription-templates', 'GET', $ownerToken, $tenantId),
        200,
        'An authorised account can list templates in its tenant',
    );
    $templateRecord = $templateList['templates'][0] ?? null;
    if (
        !is_array($templateRecord)
        || (string)($templateRecord['id'] ?? '') !== (string)($template['id'] ?? '')
        || ($templateRecord['diagnosis'] ?? null) !== 'Test-only assessment'
        || count($templateRecord['items'] ?? []) !== 1
        || ($templateRecord['items'][0]['dose_label'] ?? null) !== 'Integration test dose option'
    ) {
        throw new RuntimeException('The prescription template response is missing its tenant-scoped item details.');
    }
    $assertStatus(
        $request(
            'mt-prescription-templates',
            'POST',
            $staffToken,
            $tenantId,
            [],
            ['name' => 'Unauthorised template', 'items' => []],
        ),
        403,
        'A receptionist without prescription-create permission cannot create templates',
    );
    $assertStatus(
        $request(
            'mt-prescription-templates',
            'PUT',
            $ownerToken,
            '80000000-0000-4000-8000-000000000010',
            ['id' => (string)$template['id']],
            [
                'name' => 'Updated integration template',
                'diagnosis' => 'Updated test-only assessment',
                'notes' => 'Review each patient detail.',
                'items' => [[
                    'medicine_id' => $medicine['id'],
                    'dose_id' => $dose['id'],
                    'frequency' => 'Updated test frequency',
                    'duration' => 'Updated test duration',
                    'instructions' => 'Updated test directions',
                ]],
            ],
        ),
        403,
        'A user cannot update a template in a tenant where they have no membership',
    );
    $assertStatus(
        $request(
            'mt-prescription-templates',
            'PUT',
            $ownerToken,
            $tenantId,
            ['id' => (string)$template['id']],
            [
                'name' => 'Updated integration template',
                'diagnosis' => 'Updated test-only assessment',
                'notes' => 'Review each patient detail.',
                'items' => [[
                    'medicine_id' => $medicine['id'],
                    'dose_id' => $dose['id'],
                    'frequency' => 'Updated test frequency',
                    'duration' => 'Updated test duration',
                    'instructions' => 'Updated test directions',
                ]],
            ],
        ),
        200,
        'An authorised account can update a template in its tenant',
    );
    $assertStatus(
        $request(
            'mt-prescription-templates',
            'DELETE',
            $ownerToken,
            $tenantId,
            ['id' => (string)$template['id']],
        ),
        200,
        'An authorised account can archive a template',
    );
    $archivedTemplates = $assertStatus(
        $request('mt-prescription-templates', 'GET', $ownerToken, $tenantId),
        200,
        'Archived templates are excluded from the active template list',
    );
    if (($archivedTemplates['templates'] ?? null) !== []) {
        throw new RuntimeException('An archived prescription template remained in the active list.');
    }
    $revenueCountBeforePrescription = (int)$db->query(
        'SELECT COUNT(*) FROM revenue_entries WHERE tenant_id = ' . $db->quote($tenantId)
    )->fetchColumn();
    $visitPayload = [
        'patient_id' => $patientId,
        'clinic_id' => $clinicId,
        'visited_at' => gmdate('Y-m-d H:i:s'),
    ];
    $assertStatus(
        $request('mt-module', 'POST', $ownerToken, $tenantId, ['module' => 'visits'], $visitPayload),
        400,
        'A visit cannot be saved without a bill amount',
    );
    $assertStatus(
        $request(
            'mt-module',
            'POST',
            $ownerToken,
            $tenantId,
            ['module' => 'visits'],
            [...$visitPayload, 'fee_amount' => 0],
        ),
        400,
        'A visit cannot be saved with a zero bill amount',
    );
    $visit = $assertStatus(
        $request(
            'mt-module',
            'POST',
            $ownerToken,
            $tenantId,
            ['module' => 'visits'],
            [...$visitPayload, 'fee_amount' => 1250, 'amount_paid' => 500, 'payment_mode' => 'cash'],
        ),
        201,
        'A visit creates a bill when the required amount is entered',
    );
    if (($visit['bill_created'] ?? false) !== true || empty($visit['record_id'])) {
        throw new RuntimeException('The visit API did not return its bill and visit identifiers.');
    }
    $prescription = $assertStatus(
        $request(
            'mt-prescriptions',
            'POST',
            $ownerToken,
            $tenantId,
            [],
            [
                'clinic_id' => $clinicId,
                'patient_id' => $patientId,
                'visit_id' => (string)$visit['record_id'],
                'diagnosis' => 'Integration test assessment',
                'notes' => 'Test-only instructions',
                'items' => [[
                    'medicine_id' => $medicine['id'],
                    'dose_id' => $dose['id'],
                    'frequency' => 'Test-only frequency',
                    'duration' => 'Test-only duration',
                    'instructions' => 'Test-only directions',
                ]],
            ],
        ),
        201,
        'A clinician can save a patient-linked prescription',
    );
    $assertStatus(
        $request(
            'mt-prescriptions',
            'PUT',
            $ownerToken,
            $tenantId,
            ['id' => (string)$prescription['id']],
            [
                'clinic_id' => $clinicId,
                'patient_id' => $patientId,
                'visit_id' => (string)$visit['record_id'],
                'diagnosis' => 'Updated integration assessment',
                'notes' => 'Updated test-only instructions',
                'items' => [[
                    'medicine_id' => $medicine['id'],
                    'dose_id' => $dose['id'],
                    'frequency' => 'Updated frequency',
                    'duration' => 'Updated duration',
                    'instructions' => 'Updated directions',
                ]],
            ],
        ),
        200,
        'A clinician can edit a patient-linked prescription',
    );
    $prescriptionList = $assertStatus(
        $request('mt-prescriptions', 'GET', $ownerToken, $tenantId, ['patient_id' => $patientId]),
        200,
        'A clinician can retrieve prescriptions for a patient in the same tenant',
    );
    $prescriptionRecord = $prescriptionList['prescriptions'][0] ?? null;
    $revenueCountAfterPrescription = (int)$db->query(
        'SELECT COUNT(*) FROM revenue_entries WHERE tenant_id = ' . $db->quote($tenantId)
    )->fetchColumn();
    if (
        !is_array($prescriptionRecord)
        || (string)($prescriptionRecord['id'] ?? '') !== (string)($prescription['id'] ?? '')
        || ($prescriptionRecord['patient_id'] ?? null) !== $patientId
        || (string)($prescriptionRecord['visit_id'] ?? '') !== (string)$visit['record_id']
        || ($prescriptionRecord['diagnosis'] ?? null) !== 'Updated integration assessment'
        || count($prescriptionRecord['items'] ?? []) !== 1
        || ($prescriptionRecord['items'][0]['dose_label'] ?? null) !== 'Integration test dose option'
        || ($prescriptionRecord['items'][0]['frequency'] ?? null) !== 'Updated frequency'
        || $revenueCountAfterPrescription !== $revenueCountBeforePrescription
    ) {
        throw new RuntimeException('The patient prescription response is incomplete or unexpectedly changed clinic billing.');
    }
    $prescriptionEditAudit = $db->prepare(
        "SELECT COUNT(*) FROM tenant_audit_logs
         WHERE tenant_id = ? AND actor_id = ? AND action = 'prescription.updated' AND resource_id = ?"
    );
    $prescriptionEditAudit->execute([$tenantId, $ownerId, (string)$prescription['id']]);
    if ((int)$prescriptionEditAudit->fetchColumn() !== 1) {
        throw new RuntimeException('Prescription edits were not recorded in the tenant audit log.');
    }
    $clinicSchedules = $assertStatus(
        $request('tenant-clinic-schedules', 'GET', $ownerToken, $tenantId),
        200,
        'The tenant owner can load schedules for clinics in their workspace',
    );
    if (
        count($clinicSchedules['clinics'] ?? []) !== 1
        || ($clinicSchedules['clinics'][0]['slug'] ?? null) !== 'fixture-clinic'
        || ($clinicSchedules['clinics'][0]['slot_duration_minutes'] ?? null) !== 30
        || ($clinicSchedules['clinics'][0]['appointments_per_slot'] ?? null) !== 2
    ) {
        throw new RuntimeException('The clinic schedule list returned missing or cross-tenant clinics.');
    }
    $blockStart = $testAppointmentStart->modify('+3 days')->setTime(12, 0);
    $blockEnd = $blockStart->modify('+30 minutes');
    $block = $assertStatus(
        $request(
            'mt-appointment-blocks',
            'POST',
            $ownerToken,
            $tenantId,
            [],
            [
                'clinic_slug' => 'fixture-clinic',
                'starts_at' => $blockStart->format('Y-m-d\TH:i:sP'),
                'ends_at' => $blockEnd->format('Y-m-d\TH:i:sP'),
                'reason' => 'Integration test',
            ],
        ),
        201,
        'The owner can create a tenant-scoped appointment availability block',
    );
    $savedBlock = $db->prepare('SELECT tenant_id, clinic_id FROM appointment_blocks WHERE id = ?');
    $savedBlock->execute([$block['id'] ?? '']);
    $savedBlockRow = $savedBlock->fetch();
    if (
        !$savedBlockRow
        || $savedBlockRow['tenant_id'] !== $tenantId
        || (string)$savedBlockRow['clinic_id'] !== $clinicId
    ) {
        throw new RuntimeException('The appointment block was not stored against the selected clinic tenant.');
    }
    $assertStatus(
        $request(
            'mt-appointment-blocks',
            'GET',
            $staffToken,
            $tenantId,
        ),
        200,
        'A receptionist can view tenant appointment blocks',
    );
    $assertStatus(
        $request(
            'mt-appointment-blocks',
            'GET',
            $ownerToken,
            '80000000-0000-4000-8000-000000000010',
        ),
        403,
        'An owner cannot list appointment blocks in a tenant without membership',
    );
    $assertStatus(
        $request(
            'mt-appointment-blocks',
            'DELETE',
            $ownerToken,
            $tenantId,
            ['id' => (string)$block['id']],
        ),
        200,
        'The owner can remove an appointment block in their tenant',
    );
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
            'slot_duration_minutes' => 15,
            'appointments_per_slot' => 3,
            'schedules' => $invalidSchedules,
        ]),
        400,
        'The tenant API rejects invalid clinic hours',
    );
    $assertStatus(
        $request('tenant-clinic-schedules', 'PUT', $ownerToken, $tenantId, [], [
            'clinic_slug' => 'fixture-clinic',
            'slot_duration_minutes' => 15,
            'appointments_per_slot' => 3,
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
    $capacityAppointmentBody = [
        'clinic_id' => $clinicId,
        'patient_id' => $patientId,
        'appointment_at' => $testAppointmentStart->format('Y-m-d H:i:s'),
        'service_type' => 'OPD',
        'specialty' => 'pediatrician',
        'doctor_user_id' => $doctorId,
    ];
    for ($capacityIndex = 0; $capacityIndex < 2; $capacityIndex++) {
        $assertStatus(
            $request('mt-module', 'POST', $ownerToken, $tenantId, ['module' => 'appointments'], $capacityAppointmentBody),
            201,
            'Staff appointment creation honors the configured slot capacity',
        );
    }
    $assertStatus(
        $request('mt-module', 'POST', $ownerToken, $tenantId, ['module' => 'appointments'], $capacityAppointmentBody),
        409,
        'Staff appointment creation rejects a full configured slot',
    );
    $assertStatus(
        $request(
            'mt-module',
            'PATCH',
            $ownerToken,
            $tenantId,
            ['module' => 'appointments', 'id' => (string)$inlineAppointment['id']],
            ['appointment_at' => $testAppointmentStart->format('Y-m-d H:i:s')],
        ),
        409,
        'Staff appointment rescheduling rejects a full configured slot',
    );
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
    $pathContext = $assertStatus(
        $request(
            'tenant-context',
            'GET',
            '',
            $tenantId,
            ['site_slug' => 'fixtureclinic'],
            null,
            'https://preview.integration-test.invalid',
        ),
        200,
        'A public path resolves its published tenant site on an unverified preview host',
    );
    if (
        ($pathContext['tenant']['id'] ?? null) !== $tenantId
        || ($pathContext['site']['path_slug'] ?? null) !== 'fixtureclinic'
        || ($pathContext['site']['profile']['brand_name'] ?? null) !== 'Fixture Clinic'
        || isset($pathContext['site']['profile']['internal_secret'])
    ) {
        throw new RuntimeException('The public path did not return its tenant and public profile.');
    }
    $missingPathContext = $assertStatus(
        $request(
            'tenant-context',
            'GET',
            '',
            $tenantId,
            ['site_slug' => 'not-published'],
            null,
            'https://tenant.integration-test.invalid',
        ),
        200,
        'An unknown public path does not fall back to the verified hostname tenant',
    );
    if (($missingPathContext['tenant'] ?? null) !== null || ($missingPathContext['clinics'] ?? []) !== []) {
        throw new RuntimeException('An unknown site path unexpectedly exposed a tenant or clinic.');
    }
    $tenantSlugQuery = $db->prepare('SELECT slug FROM tenants WHERE id = ?');
    $tenantSlugQuery->execute([$tenantId]);
    $tenantSlug = (string)$tenantSlugQuery->fetchColumn();
    $previewContext = $assertStatus(
        $request(
            'tenant-context',
            'GET',
            '',
            $tenantId,
            ['tenant_slug' => $tenantSlug],
            null,
            'https://preview.integration-test.invalid',
        ),
        200,
        'A public tenant slug resolves a clinic from an unverified preview host',
    );
    if (($previewContext['tenant']['id'] ?? null) !== $tenantId) {
        throw new RuntimeException('The public tenant slug did not resolve the expected clinic.');
    }
    $assertStatus(
        $request(
            'mt-dashboard',
            'GET',
            $ownerToken,
            $tenantId,
            [],
            null,
            'https://preview.integration-test.invalid',
        ),
        403,
        'An unverified preview host cannot access private tenant APIs by using a public slug',
    );
    $assertStatus(
        $request(
            'public-appointment-booking',
            'OPTIONS',
            '',
            $tenantId,
            ['tenant_slug' => $tenantSlug],
            null,
            'https://preview.integration-test.invalid',
            'POST',
        ),
        204,
        'An unverified preview host can preflight the public booking endpoint by tenant slug',
    );
    $assertStatus(
        $request(
            'public-appointment-booking',
            'OPTIONS',
            '',
            $tenantId,
            ['site_slug' => 'fixtureclinic'],
            null,
            'https://preview.integration-test.invalid',
            'POST',
        ),
        204,
        'An unverified preview host can preflight public booking by published path',
    );
    $availableSlots = $assertStatus(
        $request(
            'public-appointment-slots',
            'GET',
            '',
            $tenantId,
            [
                'clinic' => 'fixture-clinic',
                'date' => $testAppointmentStart->format('Y-m-d'),
                'site_slug' => 'fixtureclinic',
            ],
            null,
            'https://preview.integration-test.invalid',
        ),
        200,
        'A verified clinic domain lists only its scheduled appointment times',
    );
    $bookableSlot = $availableSlots['slots'][0] ?? null;
    if (
        !is_array($bookableSlot)
        || ($bookableSlot['available'] ?? 0) < 1
        || ($bookableSlot['start'] ?? null) !== '9:15 AM'
        || ($bookableSlot['capacity'] ?? null) !== 3
    ) {
        throw new RuntimeException('The clinic did not return the expected available appointment slot.');
    }
    if (!in_array('4:15 PM', array_column($availableSlots['slots'] ?? [], 'start'), true)) {
        throw new RuntimeException('The clinic did not return availability from its second daily session.');
    }
    $bookingBody = [
        'clinic_slug' => 'fixture-clinic',
        'service_type' => 'OPD',
        'specialty' => 'pediatrician',
        'appointment_at' => (new DateTimeImmutable(
            (string)$bookableSlot['appointment_at'],
            new DateTimeZone('UTC'),
        ))->format('Y-m-d\TH:i:s\Z'),
        'patient_name' => 'Public Booking Patient',
        'phone' => '5551230008',
        'email' => 'booking@example.invalid',
        'relationship' => 'self',
        'consent' => true,
        'site_slug' => 'fixtureclinic',
    ];
    $publicBooking = $assertStatus(
        $request(
            'public-appointment-booking',
            'POST',
            '',
            $tenantId,
            ['site_slug' => 'fixtureclinic'],
            $bookingBody,
            'https://preview.integration-test.invalid',
        ),
        201,
        'Public booking creates a tenant-scoped appointment with consent',
    );
    $bookingRecord = $db->prepare(
        'SELECT a.tenant_id, a.created_by, a.specialty, a.public_booking_consent_at, p.tenant_id AS patient_tenant_id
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
        || $bookingData['specialty'] !== 'pediatrician'
        || !$bookingData['public_booking_consent_at']
    ) {
        throw new RuntimeException('The public booking is missing tenant ownership, specialty or recorded consent.');
    }
    $bookingDate = (new DateTimeImmutable(
        (string)$bookingBody['appointment_at'],
        new DateTimeZone('UTC'),
    ))->setTimezone(new DateTimeZone('Asia/Kolkata'))->format('Y-m-d');
    $publicAppointmentList = $assertStatus(
        $request(
            'mt-module',
            'GET',
            $ownerToken,
            $tenantId,
            [
                'module' => 'appointments',
                'from' => $bookingDate,
                'to' => $bookingDate,
                'clinic_id' => $clinicId,
            ],
        ),
        200,
        'The tenant appointment list includes a public booking',
    );
    $listedPublicBooking = array_values(array_filter(
        $publicAppointmentList['appointments'] ?? [],
        static fn(array $row): bool => (string)($row['id'] ?? '') === (string)$publicBooking['id'],
    ))[0] ?? null;
    if (
        !is_array($listedPublicBooking)
        || ($listedPublicBooking['patient_name'] ?? null) !== 'Public Booking Patient'
        || ($listedPublicBooking['status'] ?? null) !== 'confirmed'
    ) {
        throw new RuntimeException('The public appointment is missing from the tenant appointment list.');
    }
    $upcomingAppointmentList = $assertStatus(
        $request(
            'mt-module',
            'GET',
            $ownerToken,
            $tenantId,
            ['module' => 'appointments', 'from' => $bookingDate, 'upcoming' => '1', 'ascending' => '1'],
        ),
        200,
        'The tenant appointment list supports upcoming appointments with a start date',
    );
    if (!in_array(
        (string)$publicBooking['id'],
        array_map(
            static fn(array $row): string => (string)($row['id'] ?? ''),
            $upcomingAppointmentList['appointments'] ?? [],
        ),
        true,
    )) {
        throw new RuntimeException('The upcoming appointment list omitted a public booking.');
    }
    $invalidSpecialtyBooking = $bookingBody;
    $invalidSpecialtyBooking['specialty'] = 'unassigned-specialty';
    $assertStatus(
        $request('public-appointment-booking', 'POST', '', $tenantId, [], $invalidSpecialtyBooking),
        400,
        'Public booking rejects unsupported specialties',
    );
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
