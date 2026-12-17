<?php
declare(strict_types=1);

function pc_mt_public_tenant_by_slug(PDO $db, string $tenantSlug): ?array
{
    if (!preg_match('/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/', $tenantSlug)) {
        return null;
    }
    $query = $db->prepare(
        'SELECT id, slug, name FROM tenants WHERE slug = ? AND is_active = 1 LIMIT 1'
    );
    $query->execute([$tenantSlug]);
    $tenant = $query->fetch();
    return $tenant ?: null;
}

function pc_mt_public_profile(array $profile): array
{
    $clean = [];
    foreach ([
        'brand_name', 'brand_caption', 'clinic_name', 'hero_eyebrow', 'headline', 'description',
        'doctor_name', 'doctor_role', 'registration', 'experience', 'phone', 'email',
    ] as $field) {
        if (is_string($profile[$field] ?? null)) {
            $clean[$field] = $profile[$field];
        }
    }
    foreach (['specialties', 'services'] as $field) {
        $clean[$field] = [];
        foreach (is_array($profile[$field] ?? null) ? $profile[$field] : [] as $choice) {
            if (!is_array($choice) || !is_string($choice['value'] ?? null) || !is_string($choice['label'] ?? null)) {
                continue;
            }
            $publicChoice = ['value' => $choice['value'], 'label' => $choice['label']];
            if (is_string($choice['description'] ?? null)) {
                $publicChoice['description'] = $choice['description'];
            }
            $clean[$field][] = $publicChoice;
        }
    }
    foreach (['credentials', 'service_highlights'] as $field) {
        if (is_array($profile[$field] ?? null)) {
            $clean[$field] = array_values(array_filter($profile[$field], 'is_string'));
        }
    }
    return $clean;
}

function pc_mt_public_site_by_path(PDO $db, string $pathSlug): ?array
{
    if (preg_match('/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/', $pathSlug) !== 1) {
        return null;
    }
    $query = $db->prepare(
        'SELECT t.id, t.slug, t.name, s.path_slug, s.template_key, s.public_profile
         FROM tenant_public_sites s
         JOIN tenants t ON t.id = s.tenant_id
         WHERE s.path_slug = ? AND s.is_published = 1 AND t.is_active = 1
         LIMIT 1'
    );
    $query->execute([$pathSlug]);
    $site = $query->fetch();
    if (!$site) {
        return null;
    }
    $profile = json_decode((string)$site['public_profile'], true, 512, JSON_THROW_ON_ERROR);
    if (!is_array($profile)) {
        throw new RuntimeException('The published clinic profile is invalid.');
    }
    $site['profile'] = pc_mt_public_profile($profile);
    unset($site['public_profile']);
    return $site;
}

function pc_mt_public_site_for_tenant(PDO $db, array $tenant): ?array
{
    $query = $db->prepare(
        'SELECT path_slug, template_key, public_profile
         FROM tenant_public_sites
         WHERE tenant_id = ? AND is_published = 1
         LIMIT 1'
    );
    $query->execute([$tenant['id']]);
    $site = $query->fetch();
    if (!$site) {
        return null;
    }
    $profile = json_decode((string)$site['public_profile'], true, 512, JSON_THROW_ON_ERROR);
    if (!is_array($profile)) {
        throw new RuntimeException('The published clinic profile is invalid.');
    }
    $site['profile'] = pc_mt_public_profile($profile);
    unset($site['public_profile']);
    return $site;
}

function pc_mt_public_tenant(PDO $db, string $tenantSlug = '', string $siteSlug = ''): array
{
    $site = null;
    if ($siteSlug !== '') {
        $site = pc_mt_public_site_by_path($db, $siteSlug);
        $tenant = $site;
    } else {
        $tenant = pc_mt_resolve_domain($db) ?? pc_mt_public_tenant_by_slug($db, $tenantSlug);
        if ($tenant) {
            $site = pc_mt_public_site_for_tenant($db, $tenant);
        }
    }
    if (!$tenant) {
        throw new ApiError('This clinic website is not available on this domain.', 404);
    }
    $tenant['public_site'] = $site;
    return $tenant;
}

function pc_mt_public_context(
    PDO $db,
    array $config,
    string $tenantSlug = '',
    string $siteSlug = '',
): never
{
    try {
        $tenant = pc_mt_public_tenant($db, $tenantSlug, $siteSlug);
    } catch (ApiError $error) {
        if ($error->status === 404) {
            pc_json(['tenant' => null, 'site' => null, 'clinics' => []]);
        }
        throw $error;
    }
    pc_mt_public_rate_limit($db, $tenant, $config, 'context', 120, 900);

    $query = $db->prepare(
        'SELECT c.id, c.slug, c.name, c.address, c.phone, c.map_url,
                c.slot_duration_minutes, c.appointments_per_slot,
                s.day_of_week, s.session_number, s.opens_at, s.closes_at, s.is_active
         FROM clinics c
         LEFT JOIN clinic_schedules s
           ON s.clinic_id = c.id AND s.tenant_id = c.tenant_id
         WHERE c.tenant_id = ? AND c.is_active = 1
         ORDER BY c.name, s.day_of_week, s.opens_at'
    );
    $query->execute([$tenant['id']]);
    $clinics = [];
    foreach ($query->fetchAll() as $row) {
        $slug = (string)$row['slug'];
        if (!isset($clinics[$slug])) {
            $clinics[$slug] = [
                'id' => $row['id'],
                'slug' => $slug,
                'name' => $row['name'],
                'address' => $row['address'],
                'phone' => $row['phone'],
                'map_url' => $row['map_url'],
                'slot_duration_minutes' => (int)$row['slot_duration_minutes'],
                'appointments_per_slot' => (int)$row['appointments_per_slot'],
                'schedules' => [],
            ];
        }
        if ($row['day_of_week'] !== null) {
            $clinics[$slug]['schedules'][] = [
                'day_of_week' => (int)$row['day_of_week'],
                'opens_at' => substr((string)$row['opens_at'], 0, 5),
                'closes_at' => substr((string)$row['closes_at'], 0, 5),
                'is_active' => (bool)$row['is_active'],
                'session_number' => (int)$row['session_number'],
            ];
        }
    }
    pc_json([
        'tenant' => [
            'id' => $tenant['id'],
            'slug' => $tenant['slug'],
            'name' => $tenant['name'],
        ],
        'site' => $tenant['public_site'] ? [
            'path_slug' => $tenant['public_site']['path_slug'],
            'template_key' => $tenant['public_site']['template_key'],
            'profile' => $tenant['public_site']['profile'],
        ] : null,
        'clinics' => array_values($clinics),
    ]);
}

function pc_mt_public_rate_limit(
    PDO $db,
    array $tenant,
    array $config,
    string $bucket,
    int $limit,
    int $windowSeconds,
): void {
    if (preg_match('/^[a-z0-9-]{1,32}$/', $bucket) !== 1 || $limit < 1) {
        throw new ApiError('The request limit could not be applied.', 500);
    }
    $ip = (string)($_SERVER['REMOTE_ADDR'] ?? '');
    if ($ip === '') {
        throw new ApiError('Unable to verify this request. Please try again.', 400);
    }
    $ipHash = hash_hmac('sha256', $ip, (string)$config['app_key']);
    $windowSeconds = max(60, min(86400, $windowSeconds));
    $resetCondition = "window_started_at <= DATE_SUB(UTC_TIMESTAMP(), INTERVAL {$windowSeconds} SECOND)";
    $db->prepare(
        "INSERT INTO tenant_public_rate_limits
         (tenant_id, ip_hash, bucket, window_started_at, request_count)
         VALUES (?, ?, ?, UTC_TIMESTAMP(), 1)
         ON DUPLICATE KEY UPDATE
           request_count = IF({$resetCondition}, 1, request_count + 1),
           window_started_at = IF({$resetCondition}, UTC_TIMESTAMP(), window_started_at)"
    )->execute([$tenant['id'], $ipHash, $bucket]);
    $query = $db->prepare(
        'SELECT request_count FROM tenant_public_rate_limits
         WHERE tenant_id = ? AND ip_hash = ? AND bucket = ?'
    );
    $query->execute([$tenant['id'], $ipHash, $bucket]);
    if ((int)$query->fetchColumn() > $limit) {
        throw new ApiError('Too many requests. Please wait before trying again.', 429);
    }
    $db->exec(
        'DELETE FROM tenant_public_rate_limits
         WHERE window_started_at < UTC_TIMESTAMP() - INTERVAL 2 DAY LIMIT 500'
    );
}

function pc_mt_public_slots(PDO $db, array $tenant, string $clinicSlug, string $dateValue): never
{
    $clinicQuery = $db->prepare(
        'SELECT id, slot_duration_minutes, appointments_per_slot
         FROM clinics WHERE tenant_id = ? AND slug = ? AND is_active = 1'
    );
    $clinicQuery->execute([$tenant['id'], $clinicSlug]);
    $clinic = $clinicQuery->fetch();
    if (!$clinic) {
        throw new ApiError('This clinic is not available for online booking.', 404);
    }
    $clinicId = (string)$clinic['id'];
    $slotMinutes = (int)$clinic['slot_duration_minutes'];
    $slotCapacity = (int)$clinic['appointments_per_slot'];
    if (!in_array($slotMinutes, [15, 30], true) || $slotCapacity < 1 || $slotCapacity > 100) {
        throw new ApiError('The clinic appointment settings are invalid. Please contact the clinic.', 503);
    }

    $zone = new DateTimeZone('Asia/Kolkata');
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $dateValue, $zone);
    $dateErrors = DateTimeImmutable::getLastErrors();
    if (
        $date === false
        || $date->format('Y-m-d') !== $dateValue
        || ($dateErrors !== false && ($dateErrors['warning_count'] || $dateErrors['error_count']))
        || $date < new DateTimeImmutable('today', $zone)
        || $date > (new DateTimeImmutable('today', $zone))->modify('+90 days')
    ) {
        throw new ApiError('Choose a valid date within the next 90 days.');
    }

    $scheduleQuery = $db->prepare(
        'SELECT opens_at, closes_at FROM clinic_schedules
         WHERE tenant_id = ? AND clinic_id = ? AND day_of_week = ? AND is_active = 1
         ORDER BY opens_at'
    );
    $scheduleQuery->execute([$tenant['id'], $clinicId, (int)$date->format('N')]);
    $schedules = $scheduleQuery->fetchAll();
    $dayStartUtc = $date->setTime(0, 0)->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    $dayEndUtc = $date->modify('+1 day')->setTime(0, 0)->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    $appointmentsQuery = $db->prepare(
        "SELECT appointment_at, COUNT(*) AS booked
         FROM appointments
         WHERE tenant_id = ? AND clinic_id = ? AND appointment_at >= ? AND appointment_at < ?
           AND status IN ('confirmed', 'completed', 'no_show')
         GROUP BY appointment_at"
    );
    $appointmentsQuery->execute([$tenant['id'], $clinicId, $dayStartUtc, $dayEndUtc]);
    $bookedBySlot = [];
    foreach ($appointmentsQuery->fetchAll() as $row) {
        $appointment = (new DateTimeImmutable((string)$row['appointment_at'], new DateTimeZone('UTC')))
            ->setTimezone($zone);
        foreach ($schedules as $schedule) {
            $sessionStart = new DateTimeImmutable(
                $date->format('Y-m-d') . ' ' . $schedule['opens_at'],
                $zone,
            );
            $sessionEnd = new DateTimeImmutable(
                $date->format('Y-m-d') . ' ' . $schedule['closes_at'],
                $zone,
            );
            if ($appointment < $sessionStart || $appointment >= $sessionEnd) {
                continue;
            }
            $offset = ($appointment->getTimestamp() - $sessionStart->getTimestamp()) / 60;
            $slotStart = $sessionStart->modify('+' . (intdiv((int)$offset, $slotMinutes) * $slotMinutes) . ' minutes');
            $key = $slotStart->format('Y-m-d H:i:s');
            $bookedBySlot[$key] = ($bookedBySlot[$key] ?? 0) + (int)$row['booked'];
            break;
        }
    }
    $blocksQuery = $db->prepare(
        'SELECT starts_at, ends_at FROM appointment_blocks
         WHERE tenant_id = ? AND (clinic_id = ? OR clinic_id IS NULL)
           AND starts_at < ? AND ends_at > ?'
    );
    $blocksQuery->execute([$tenant['id'], $clinicId, $dayEndUtc, $dayStartUtc]);
    $blocks = $blocksQuery->fetchAll();
    $slots = [];
    $now = new DateTimeImmutable('now', $zone);
    foreach ($schedules as $schedule) {
        $start = new DateTimeImmutable($date->format('Y-m-d') . ' ' . $schedule['opens_at'], $zone);
        $close = new DateTimeImmutable($date->format('Y-m-d') . ' ' . $schedule['closes_at'], $zone);
        while ($start->modify("+{$slotMinutes} minutes") <= $close) {
            $end = $start->modify("+{$slotMinutes} minutes");
            if ($start > $now) {
                $startUtc = $start->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
                $endUtc = $end->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
                $isBlocked = false;
                foreach ($blocks as $block) {
                    if ($block['starts_at'] < $endUtc && $block['ends_at'] > $startUtc) {
                        $isBlocked = true;
                        break;
                    }
                }
                $booked = (int)($bookedBySlot[$start->format('Y-m-d H:i:s')] ?? 0);
                $slots[] = [
                    'appointment_at' => $startUtc,
                    'start' => $start->format('g:i A'),
                    'end' => $end->format('g:i A'),
                    'booked' => $booked,
                    'capacity' => $slotCapacity,
                    'available' => $isBlocked ? 0 : max(0, $slotCapacity - $booked),
                    'blocked' => $isBlocked,
                ];
            }
            $start = $end;
        }
    }
    pc_json(['slots' => $slots]);
}

function pc_mt_create_public_booking(
    PDO $db,
    array $tenant,
    array $config,
    array $body,
): never {
    $name = trim((string)($body['patient_name'] ?? ''));
    if (mb_strlen($name) < 2 || mb_strlen($name) > 120 || preg_match('/[\x00-\x1F\x7F]/u', $name)) {
        throw new ApiError('Enter a patient name between 2 and 120 characters.');
    }
    $phoneInput = trim((string)($body['phone'] ?? ''));
    $phone = pc_normalize_auth_phone($phoneInput);
    if ($phone === null) {
        throw new ApiError('Enter a valid mobile number so the clinic can contact you.');
    }
    $email = trim((string)($body['email'] ?? ''));
    if (mb_strlen($email) > 254 || ($email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL) === false)) {
        throw new ApiError('Enter a valid email address or leave it blank.');
    }
    $relationship = trim((string)($body['relationship'] ?? 'self'));
    if ($relationship === '') {
        $relationship = 'self';
    }
    if (mb_strlen($relationship) > 80 || preg_match('/[\x00-\x1F\x7F]/u', $relationship)) {
        throw new ApiError('Enter a valid patient relationship.');
    }
    $clinicSlug = trim((string)($body['clinic_slug'] ?? ''));
    if (!preg_match('/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/', $clinicSlug)) {
        throw new ApiError('Choose a valid clinic location.');
    }
    $serviceType = (string)($body['service_type'] ?? '');
    $publicProfile = $tenant['public_site']['profile'] ?? null;
    $allowedServices = is_array($publicProfile['services'] ?? null)
        ? array_column($publicProfile['services'], 'value')
        : ['OPD', 'ENDOSCOPY', 'MINOR_S1', 'MAJOR_S2'];
    if (!in_array($serviceType, $allowedServices, true)) {
        throw new ApiError('Select one of the available appointment services.');
    }
    $specialty = trim((string)($body['specialty'] ?? ''));
    $allowedSpecialties = is_array($publicProfile['specialties'] ?? null)
        ? array_column($publicProfile['specialties'], 'value')
        : ['gynecologist', 'pediatrician', 'ophthalmologist'];
    if (!in_array($specialty, $allowedSpecialties, true)) {
        throw new ApiError('Select one of the available clinic specialties.');
    }
    $consent = filter_var($body['consent'] ?? null, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
    if ($consent !== true) {
        throw new ApiError('Please confirm the privacy notice before submitting a booking.');
    }
    $appointmentInput = (string)($body['appointment_at'] ?? '');
    if (!preg_match(
        '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/',
        $appointmentInput,
    )) {
        throw new ApiError('Choose a valid appointment date and time.');
    }
    $normalizedAppointment = str_replace('Z', '+00:00', $appointmentInput);
    $hasFraction = preg_match('/\.(\d{1,6})/', $normalizedAppointment, $fraction) === 1;
    if ($hasFraction) {
        $normalizedAppointment = preg_replace_callback(
            '/\.(\d{1,6})/',
            static fn(array $match): string => '.' . str_pad($match[1], 6, '0'),
            $normalizedAppointment,
        ) ?? throw new ApiError('Choose a valid appointment date and time.');
    }
    $appointment = DateTimeImmutable::createFromFormat(
        $hasFraction ? '!Y-m-d\TH:i:s.uP' : '!Y-m-d\TH:i:sP',
        $normalizedAppointment,
    );
    $dateErrors = DateTimeImmutable::getLastErrors();
    if (
        $appointment === false
        || ($dateErrors !== false && ($dateErrors['warning_count'] > 0 || $dateErrors['error_count'] > 0))
    ) {
        throw new ApiError('Choose a valid appointment date and time.');
    }
    $appointment = $appointment->setTimezone(new DateTimeZone('Asia/Kolkata'));
    if ($appointment <= new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata'))) {
        throw new ApiError('Appointments must be booked for a future date and time.');
    }
    if ($appointment > (new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata')))->modify('+90 days')) {
        throw new ApiError('Appointments can only be booked within the next 90 days.');
    }
    $appointmentUtc = $appointment->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    $startUtc = $appointment->setTime((int)$appointment->format('H'), (int)$appointment->format('i'), 0)
        ->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    if ($appointment->format('s') !== '00' || $appointment->format('u') !== '000000') {
        throw new ApiError('Choose an available appointment time.');
    }

    $db->beginTransaction();
    try {
        $clinicQuery = $db->prepare(
            'SELECT id, slot_duration_minutes, appointments_per_slot FROM clinics
             WHERE tenant_id = ? AND slug = ? AND is_active = 1 FOR UPDATE'
        );
        $clinicQuery->execute([$tenant['id'], $clinicSlug]);
        $clinic = $clinicQuery->fetch();
        if (!$clinic) {
            throw new ApiError('This clinic is not available for online booking.', 404);
        }
        $clinicId = (string)$clinic['id'];
        $slotMinutes = (int)$clinic['slot_duration_minutes'];
        $slotCapacity = (int)$clinic['appointments_per_slot'];
        if (!in_array($slotMinutes, [15, 30], true) || $slotCapacity < 1 || $slotCapacity > 100) {
            throw new ApiError('The clinic appointment settings are invalid. Please contact the clinic.', 503);
        }

        $schedule = $db->prepare(
            'SELECT opens_at, closes_at FROM clinic_schedules
             WHERE tenant_id = ? AND clinic_id = ? AND day_of_week = ? AND is_active = 1
               AND opens_at <= ? AND closes_at >= ? LIMIT 1'
        );
        $localStart = $appointment->setTime((int)$appointment->format('H'), (int)$appointment->format('i'), 0);
        $localEnd = $localStart->modify("+{$slotMinutes} minutes");
        $schedule->execute([
            $tenant['id'],
            $clinicId,
            (int)$appointment->format('N'),
            $localStart->format('H:i:s'),
            $localEnd->format('H:i:s'),
        ]);
        $scheduleRow = $schedule->fetch();
        if (!$scheduleRow) {
            throw new ApiError('This clinic is not scheduled for the selected day or time.', 409);
        }
        [$openHour, $openMinute] = array_map('intval', explode(':', substr((string)$scheduleRow['opens_at'], 0, 5)));
        $minutesFromOpen = ((int)$localStart->format('H') * 60 + (int)$localStart->format('i'))
            - ($openHour * 60 + $openMinute);
        if ($minutesFromOpen < 0 || $minutesFromOpen % $slotMinutes !== 0) {
            throw new ApiError("Choose a clinic's {$slotMinutes}-minute appointment slot.", 409);
        }
        $endUtc = $localEnd->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        $blocked = $db->prepare(
            'SELECT 1 FROM appointment_blocks
             WHERE tenant_id = ? AND (clinic_id = ? OR clinic_id IS NULL)
               AND starts_at < ? AND ends_at > ? LIMIT 1'
        );
        $blocked->execute([$tenant['id'], $clinicId, $endUtc, $startUtc]);
        if ($blocked->fetchColumn()) {
            throw new ApiError('Appointments are blocked for this clinic during the selected time.', 409);
        }
        $count = $db->prepare(
            "SELECT COUNT(*) FROM appointments
             WHERE tenant_id = ? AND clinic_id = ? AND appointment_at >= ? AND appointment_at < ?
               AND status IN ('confirmed', 'completed', 'no_show')"
        );
        $count->execute([$tenant['id'], $clinicId, $startUtc, $endUtc]);
        if ((int)$count->fetchColumn() >= $slotCapacity) {
            throw new ApiError('This appointment time is full. Please choose another time.', 409);
        }

        $patientQuery = $db->prepare(
            "SELECT id FROM patients
             WHERE tenant_id = ? AND phone = ? AND (
               (relationship = 'self' AND ? = 'self')
               OR (full_name = ? AND relationship = ?)
             )
             ORDER BY created_at LIMIT 1 FOR UPDATE"
        );
        $patientQuery->execute([$tenant['id'], $phone, $relationship, $name, $relationship]);
        $patientId = $patientQuery->fetchColumn();
        if (!$patientId) {
            $patientCode = 'PT-' . strtoupper(bin2hex(random_bytes(5)));
            $db->prepare(
                'INSERT INTO patients
                 (tenant_id, patient_code, created_by, full_name, phone, email, relationship, clinic_id)
                 VALUES (?, ?, NULL, ?, ?, ?, ?, ?)'
            )->execute([
                $tenant['id'], $patientCode, $name, $phone, $email !== '' ? $email : null,
                $relationship, $clinicId,
            ]);
            $patientId = $db->lastInsertId();
        }

        $db->prepare(
            'INSERT INTO appointments
             (tenant_id, clinic_id, patient_id, created_by, appointment_at, service_type, specialty,
              public_booking_consent_at, public_booking_consent_version)
             VALUES (?, ?, ?, NULL, ?, ?, ?, UTC_TIMESTAMP(), ?)'
        )->execute([
            $tenant['id'], $clinicId, $patientId, $appointmentUtc, $serviceType, $specialty, 'booking-v1',
        ]);
        $appointmentId = (string)$db->lastInsertId();

        $ip = (string)($_SERVER['REMOTE_ADDR'] ?? '');
        $ipHash = $ip === '' ? null : hash_hmac('sha256', $ip, (string)$config['app_key']);
        $db->prepare(
            "INSERT INTO tenant_public_events
             (tenant_id, action, resource_id, ip_hash, request_method)
             VALUES (?, 'appointment.booked', ?, ?, ?)"
        )->execute([$tenant['id'], $appointmentId, $ipHash, strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'POST'))]);
        $db->commit();
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $error;
    }

    pc_json(['id' => $appointmentId, 'appointment_at' => $appointmentUtc], 201);
}

function pc_mt_public_route(PDO $db, array $config, string $action, string $method): bool
{
    if ($action === 'tenant-context' && $method === 'GET') {
        pc_mt_public_context(
            $db,
            $config,
            trim((string)($_GET['tenant_slug'] ?? '')),
            trim((string)($_GET['site_slug'] ?? '')),
        );
    }
    if ($action === 'public-appointment-slots' && $method === 'GET') {
        $tenant = pc_mt_public_tenant(
            $db,
            trim((string)($_GET['tenant_slug'] ?? '')),
            trim((string)($_GET['site_slug'] ?? '')),
        );
        pc_mt_public_rate_limit($db, $tenant, $config, 'slots', 60, 900);
        pc_mt_public_slots(
            $db,
            $tenant,
            trim((string)($_GET['clinic'] ?? '')),
            trim((string)($_GET['date'] ?? '')),
        );
    }
    if ($action === 'public-appointment-booking' && $method === 'POST') {
        $body = pc_body();
        $tenantSlug = trim((string)($body['tenant_slug'] ?? $_GET['tenant_slug'] ?? ''));
        $siteSlug = trim((string)($body['site_slug'] ?? $_GET['site_slug'] ?? ''));
        $tenant = pc_mt_public_tenant($db, $tenantSlug, $siteSlug);
        pc_mt_public_rate_limit($db, $tenant, $config, 'booking', 5, 3600);
        pc_mt_create_public_booking($db, $tenant, $config, $body);
    }
    return false;
}
