<?php
declare(strict_types=1);

require_once __DIR__ . '/route_policy.php';

date_default_timezone_set('UTC');

final class ApiError extends RuntimeException
{
    public function __construct(string $message, public readonly int $status = 400)
    {
        parent::__construct($message);
    }
}

function pc_json(array $payload, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
    echo json_encode(pc_json_normalize_ids($payload), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function pc_json_normalize_ids(array $payload): array
{
    foreach ($payload as $key => $value) {
        if (is_array($value)) {
            $payload[$key] = pc_json_normalize_ids($value);
        } elseif (
            (is_int($value) || is_float($value))
            && ($key === 'id' || (is_string($key) && str_ends_with($key, '_id')))
        ) {
            $payload[$key] = (string)$value;
        }
    }
    return $payload;
}

function pc_uuid(): string
{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
    $hex = bin2hex($bytes);
    return substr($hex, 0, 8) . '-' . substr($hex, 8, 4) . '-' . substr($hex, 12, 4)
        . '-' . substr($hex, 16, 4) . '-' . substr($hex, 20);
}

function pc_body(): array
{
    $decoded = json_decode(file_get_contents('php://input') ?: '', true);
    if (!is_array($decoded)) {
        throw new ApiError('Request body must be valid JSON.');
    }
    return $decoded;
}

function pc_required(array $data, string $key, int $maxLength = 4000): string
{
    $value = trim((string)($data[$key] ?? ''));
    if ($value === '' || mb_strlen($value) > $maxLength) {
        throw new ApiError("Enter a valid {$key}.");
    }
    return $value;
}

function pc_iso(?string $value): ?string
{
    if ($value === null || $value === '') {
        return null;
    }
    try {
        return (new DateTimeImmutable($value, new DateTimeZone('UTC')))
            ->setTimezone(new DateTimeZone('UTC'))
            ->format('Y-m-d\TH:i:s\Z');
    } catch (Throwable) {
        return null;
    }
}

function pc_iso_rows(array $rows, array $fields): array
{
    foreach ($rows as &$row) {
        foreach ($fields as $field) {
            if (array_key_exists($field, $row)) {
                $row[$field] = pc_iso((string)$row[$field]);
            }
        }
    }
    unset($row);
    return $rows;
}

function pc_date_range_utc(array $query): ?array
{
    $startValue = trim((string)($query['start_date'] ?? ''));
    $endValue = trim((string)($query['end_date'] ?? ''));
    if ($startValue === '' && $endValue === '') {
        return null;
    }
    if ($startValue === '' || $endValue === '') {
        throw new ApiError('Choose both a start date and an end date.');
    }

    $goa = new DateTimeZone('Asia/Kolkata');
    $start = DateTimeImmutable::createFromFormat('!Y-m-d', $startValue, $goa);
    $end = DateTimeImmutable::createFromFormat('!Y-m-d', $endValue, $goa);
    if (
        !$start || !$end
        || $start->format('Y-m-d') !== $startValue
        || $end->format('Y-m-d') !== $endValue
        || $start > $end
    ) {
        throw new ApiError('Choose a valid date range with the start date on or before the end date.');
    }

    return [
        $start->setTime(0, 0)->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s'),
        $end->modify('+1 day')->setTime(0, 0)->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s'),
    ];
}

function pc_clinic(PDO $db, string $slug): array
{
    $statement = $db->prepare('SELECT * FROM clinics WHERE slug = ? AND is_active = 1');
    $statement->execute([$slug]);
    $clinic = $statement->fetch();
    if (!$clinic) {
        throw new ApiError('The selected clinic is not available.');
    }
    return $clinic;
}

function pc_next_code(PDO $db, string $name, string $prefix): string
{
    $db->prepare('INSERT IGNORE INTO app_counters (counter_name, counter_value) VALUES (?, 0)')->execute([$name]);
    $statement = $db->prepare('SELECT counter_value FROM app_counters WHERE counter_name = ? FOR UPDATE');
    $statement->execute([$name]);
    $next = (int)$statement->fetchColumn() + 1;
    $db->prepare('UPDATE app_counters SET counter_value = ? WHERE counter_name = ?')->execute([$next, $name]);
    $year = (new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata')))->format('y');
    return sprintf('%s-%s-%06d', $prefix, $year, $next);
}

function pc_lock_invoice(PDO $db, string $invoiceId): array
{
    $billQuery = $db->prepare('SELECT * FROM revenue_entries WHERE id = ? FOR UPDATE');
    $billQuery->execute([$invoiceId]);
    $bill = $billQuery->fetch();
    if (!$bill) {
        throw new ApiError('The bill could not be found.', 404);
    }
    return $bill;
}

function pc_update_invoice(PDO $db, array $user, string $invoiceId, array $body): never
{
    pc_staff($user);

    $grossRaw = $body['gross_amount'] ?? null;
    $discountRaw = $body['discount_amount'] ?? null;
    $paidRaw = $body['amount_paid'] ?? null;
    $maxAmount = 9999999999.99;
    if (
        !is_numeric($grossRaw) || !is_finite((float)$grossRaw) || (float)$grossRaw < 0 || (float)$grossRaw > $maxAmount
        || !is_numeric($discountRaw) || !is_finite((float)$discountRaw) || (float)$discountRaw < 0 || (float)$discountRaw > $maxAmount
        || !is_numeric($paidRaw) || !is_finite((float)$paidRaw) || (float)$paidRaw < 0 || (float)$paidRaw > $maxAmount
    ) {
        throw new ApiError('Enter valid non-negative bill, discount, and received amounts.');
    }
    $gross = round((float)$grossRaw, 2);
    $discount = round((float)$discountRaw, 2);
    $received = round((float)$paidRaw, 2);
    if ($discount > $gross) {
        throw new ApiError('The discount cannot be greater than the bill amount.');
    }
    $amount = round($gross - $discount, 2);
    if ($received > $amount) {
        throw new ApiError('The amount received cannot be greater than the discounted total.');
    }
    $description = pc_required($body, 'description', 255);
    $balance = round($amount - $received, 2);
    $paymentMode = trim((string)($body['payment_mode'] ?? ''));
    $paymentDate = null;
    if ($received > 0) {
        if (!in_array($paymentMode, ['cash', 'online'], true)) {
            throw new ApiError('Choose cash or online as the payment mode.');
        }
        try {
            $paymentDate = (new DateTimeImmutable(pc_required($body, 'payment_date', 40)))
                ->setTimezone(new DateTimeZone('UTC'))
                ->format('Y-m-d H:i:s');
        } catch (Throwable) {
            throw new ApiError('Enter a valid payment date.');
        }
    }

    $db->beginTransaction();
    try {
        $bill = pc_lock_invoice($db, $invoiceId);
        $doctorShare = round($received * (float)$bill['doctor_percentage'] / 100, 2);
        $update = $db->prepare(
            'UPDATE revenue_entries
             SET paid_at = ?, payment_mode = ?,
                 amount = ?, gross_amount = ?, discount_amount = ?, amount_paid = ?, balance_amount = ?,
                 doctor_share = ?, payment_status = ?, description = ?
             WHERE id = ?'
        );
        $update->execute([
            $paymentDate,
            $received > 0 ? $paymentMode : null,
            number_format($amount, 2, '.', ''),
            number_format($gross, 2, '.', ''),
            number_format($discount, 2, '.', ''),
            number_format($received, 2, '.', ''),
            number_format($balance, 2, '.', ''),
            number_format($doctorShare, 2, '.', ''),
            $amount > 0 && $balance === 0.0 ? 'paid' : 'pending',
            $description,
            $invoiceId,
        ]);
        if ($bill['patient_id'] !== null) {
            $db->prepare(
                "INSERT INTO security_audit_events (actor_id, action, patient_id)
                 VALUES (?, 'invoice_updated', ?)"
            )->execute([$user['user_id'], $bill['patient_id']]);
        }
        $db->commit();
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $error;
    }

    pc_json(['ok' => true]);
}

function pc_bearer(): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    return preg_match('/^Bearer ([a-f0-9]{64})$/i', $header, $matches) ? strtolower($matches[1]) : null;
}

function pc_user(PDO $db, bool $required = true): ?array
{
    $token = pc_bearer();
    if ($token === null) {
        if ($required) {
            throw new ApiError('Sign in to continue.', 401);
        }
        return null;
    }
    $statement = $db->prepare(
        'SELECT p.id, p.user_id, p.full_name, p.phone, p.role, t.token_hash
         FROM api_tokens t JOIN profiles p ON p.user_id = t.user_id
         WHERE t.token_hash = ? AND t.expires_at > UTC_TIMESTAMP()'
    );
    $statement->execute([hash('sha256', $token)]);
    $user = $statement->fetch();
    if (!$user) {
        if ($required) {
            throw new ApiError('Your sign-in has expired. Please sign in again.', 401);
        }
        return null;
    }
    return $user;
}

function pc_partner_auth(array $config): void
{
    $expected = trim((string)($config['partner_api_key'] ?? ''));
    if (strlen($expected) < 32 || str_starts_with($expected, 'REPLACE_')) {
        throw new ApiError('The partner API is not configured on this server.', 503);
    }

    $provided = (string)($_SERVER['HTTP_X_PARTNER_KEY'] ?? '');
    if (!hash_equals($expected, $provided)) {
        throw new ApiError('A valid partner API key is required.', 401);
    }
}

function pc_staff(array $user): void
{
    if (!in_array($user['role'], ['doctor', 'admin'], true)) {
        throw new ApiError('This action is available to authorised clinical staff only.', 403);
    }
}

function pc_admin(array $user): void
{
    if ($user['role'] !== 'admin') {
        throw new ApiError('Only an administrator can change this setting.', 403);
    }
}

function pc_check_auth_rate(PDO $db, array $config): void
{
    $ip = (string)($_SERVER['REMOTE_ADDR'] ?? 'unknown');
    $ipHash = hash_hmac('sha256', $ip, $config['app_key']);
    $db->exec('DELETE FROM auth_attempts WHERE created_at < UTC_TIMESTAMP() - INTERVAL 1 DAY');
    $count = $db->prepare(
        'SELECT COUNT(*) FROM auth_attempts
         WHERE ip_hash = ? AND created_at > UTC_TIMESTAMP() - INTERVAL 15 MINUTE'
    );
    $count->execute([$ipHash]);
    if ((int)$count->fetchColumn() >= 20) {
        throw new ApiError('Too many sign-in attempts. Please wait 15 minutes and try again.', 429);
    }
    $db->prepare('INSERT INTO auth_attempts (ip_hash) VALUES (?)')->execute([$ipHash]);
}

function pc_auth_session(PDO $db, string $userId): array
{
    $query = $db->prepare('SELECT id, user_id, full_name, phone, role FROM profiles WHERE user_id = ?');
    $query->execute([$userId]);
    $profile = $query->fetch();
    if (!$profile) {
        throw new ApiError('The account could not be loaded. Please try again.', 500);
    }
    $token = bin2hex(random_bytes(32));
    $db->prepare(
        'INSERT INTO api_tokens (token_hash, user_id, expires_at)
         VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL 30 DAY)'
    )->execute([hash('sha256', $token), $userId]);
    return ['token' => $token, 'profile' => $profile];
}

function pc_auth(PDO $db, array $config, string $action, string $method): never
{
    if ($action === 'change-password' && $method === 'POST') {
        $user = pc_user($db);
        $body = pc_body();
        $currentPassword = (string)($body['current_password'] ?? '');
        $newPassword = (string)($body['new_password'] ?? '');
        if (mb_strlen($currentPassword) < 6 || strlen($currentPassword) > 72) {
            throw new ApiError('Enter your current password.');
        }
        if (mb_strlen($newPassword) < 10 || strlen($newPassword) > 72) {
            throw new ApiError('Choose a new password with at least 10 characters and no more than 72 UTF-8 bytes.');
        }
        pc_check_auth_rate($db, $config);
        $token = pc_bearer();
        if ($token === null) {
            throw new ApiError('Sign in to continue.', 401);
        }
        $currentTokenHash = hash('sha256', $token);
        $db->beginTransaction();
        try {
            $profile = $db->prepare('SELECT password_hash FROM profiles WHERE user_id = ? FOR UPDATE');
            $profile->execute([$user['user_id']]);
            $passwordHash = $profile->fetchColumn();
            if (!$passwordHash || !password_verify($currentPassword, (string)$passwordHash)) {
                throw new ApiError('Your current password is incorrect.', 401);
            }
            if (password_verify($newPassword, (string)$passwordHash)) {
                throw new ApiError('Choose a new password that is different from your current password.');
            }
            $db->prepare('UPDATE profiles SET password_hash = ? WHERE user_id = ?')
                ->execute([password_hash($newPassword, PASSWORD_DEFAULT), $user['user_id']]);
            $db->prepare('DELETE FROM api_tokens WHERE user_id = ? AND token_hash <> ?')
                ->execute([$user['user_id'], $currentTokenHash]);
            $db->prepare(
                "INSERT INTO tenant_audit_logs (tenant_id, actor_id, action, resource_type, resource_id, request_method)
                 SELECT tenant_id, ?, 'account.password_changed', 'profile', ?, ?
                 FROM tenant_memberships WHERE user_id = ? AND is_active = 1"
            )->execute([
                $user['user_id'],
                $user['user_id'],
                strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'POST')),
                $user['user_id'],
            ]);
            $db->commit();
        } catch (Throwable $error) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $error;
        }
        pc_json(['ok' => true, 'message' => 'Password changed. Other active sessions have been signed out.']);
    }

    if ($action === 'register' && $method === 'POST') {
        $body = pc_body();
        $phone = pc_normalize_auth_phone((string)($body['phone'] ?? ''));
        $fullName = trim((string)($body['full_name'] ?? ''));
        $password = (string)($body['password'] ?? '');
        if ($phone === null) {
            throw new ApiError('Enter a valid 10-digit mobile number.');
        }
        if ($fullName === '' || mb_strlen($fullName) > 120) {
            throw new ApiError('Enter your name (up to 120 characters).');
        }
        if (mb_strlen($password) < 6 || strlen($password) > 72) {
            throw new ApiError('Choose a password with at least 6 characters and no more than 72 UTF-8 bytes.');
        }
        pc_check_auth_rate($db, $config);
        try {
            $userId = pc_uuid();
            $insert = $db->prepare(
                'INSERT INTO profiles (user_id, full_name, phone, password_hash) VALUES (?, ?, ?, ?)'
            );
            $insert->execute([$userId, $fullName, $phone, password_hash($password, PASSWORD_DEFAULT)]);
        } catch (PDOException $error) {
            if ($error->getCode() === '23000') {
                throw new ApiError('An account with that number already exists. Sign in or contact the clinic.', 409);
            }
            throw $error;
        }
        pc_json(['message' => 'Account created. Sign in with your mobile number and password.'], 201);
    }

    if ($action === 'login' && $method === 'POST') {
        $body = pc_body();
        $phone = pc_normalize_auth_phone((string)($body['phone'] ?? ''));
        $password = (string)($body['password'] ?? '');
        if ($phone === null || mb_strlen($password) < 6 || strlen($password) > 72) {
            throw new ApiError('Enter your mobile number and password.');
        }
        pc_check_auth_rate($db, $config);
        $query = $db->prepare('SELECT user_id, password_hash FROM profiles WHERE phone = ? LIMIT 1');
        $query->execute([$phone]);
        $account = $query->fetch();
        if (!$account || !$account['password_hash'] || !password_verify($password, $account['password_hash'])) {
            throw new ApiError('The mobile number or password is incorrect.', 401);
        }
        if (password_needs_rehash($account['password_hash'], PASSWORD_DEFAULT)) {
            $db->prepare('UPDATE profiles SET password_hash = ? WHERE user_id = ?')
                ->execute([password_hash($password, PASSWORD_DEFAULT), $account['user_id']]);
        }
        pc_json(pc_auth_session($db, $account['user_id']));
    }

    if ($action === 'me' && $method === 'GET') {
        $user = pc_user($db);
        unset($user['token_hash']);
        pc_json(['profile' => $user]);
    }

    if ($action === 'logout' && $method === 'POST') {
        $token = pc_bearer();
        if ($token !== null) {
            $db->prepare('DELETE FROM api_tokens WHERE token_hash = ?')->execute([hash('sha256', $token)]);
        }
        pc_json(['ok' => true]);
    }

    throw new ApiError('Authentication route not found.', 404);
}

function pc_normalize_auth_phone(string $phone): ?string
{
    $clean = preg_replace('/[\s()-]/', '', trim($phone)) ?? '';
    if (preg_match('/^\d{10}$/', $clean)) {
        return '+91' . $clean;
    }
    if (preg_match('/^\+?[1-9]\d{7,14}$/', $clean)) {
        return str_starts_with($clean, '+') ? $clean : '+' . $clean;
    }
    return null;
}

function pc_appointment_rows(PDO $db, array $user, array $query): array
{
    $sql = 'SELECT a.id, a.appointment_at, a.service_type, a.status, p.id AS patient_id, p.full_name,
                   p.patient_code, c.name AS clinic_name
            FROM appointments a
            JOIN patients p ON p.id = a.patient_id
            JOIN clinics c ON c.id = a.clinic_id WHERE 1 = 1';
    $params = [];
    if ($user['role'] === 'patient') {
        $sql .= ' AND a.created_by = ?';
        $params[] = $user['user_id'];
    }
    if (!empty($query['mine']) && $user['role'] !== 'patient') {
        $sql .= ' AND a.created_by = ?';
        $params[] = $user['user_id'];
    }
    if (!empty($query['from'])) {
        $sql .= ' AND a.appointment_at >= ?';
        $params[] = (new DateTimeImmutable((string)$query['from']))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    }
    if (!empty($query['to'])) {
        $sql .= ' AND a.appointment_at < ?';
        $params[] = (new DateTimeImmutable((string)$query['to']))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    }
    if (isset($query['upcoming']) && $query['upcoming'] === '1') {
        $sql .= ' AND a.appointment_at >= UTC_TIMESTAMP()';
    }
    if (isset($query['include_cancelled']) && $query['include_cancelled'] !== '1') {
        $sql .= " AND a.status <> 'cancelled'";
    }
    $direction = ($query['ascending'] ?? '') === '1' ? 'ASC' : 'DESC';
    $sql .= " ORDER BY a.appointment_at {$direction} LIMIT 100";
    $statement = $db->prepare($sql);
    $statement->execute($params);
    $rows = $statement->fetchAll();
    foreach ($rows as &$row) {
        $row = [
            'id' => $row['id'],
            'appointment_at' => pc_iso($row['appointment_at']),
            'service_type' => $row['service_type'],
            'status' => $row['status'],
            'patients' => ['id' => $row['patient_id'], 'full_name' => $row['full_name'], 'patient_code' => $row['patient_code']],
            'clinics' => ['name' => $row['clinic_name']],
        ];
    }
    unset($row);
    return $rows;
}

function pc_partner_appointment(PDO $db, string $appointmentId): array
{
    $query = $db->prepare(
        'SELECT a.id, a.appointment_at, a.service_type, a.status, c.slug AS clinic_slug
         FROM appointments a
         JOIN clinics c ON c.id = a.clinic_id
         WHERE a.id = ?'
    );
    $query->execute([$appointmentId]);
    $appointment = $query->fetch();
    if (!$appointment) {
        throw new ApiError('The appointment was not found.', 404);
    }

    return [
        'appointment_id' => $appointment['id'],
        'status' => $appointment['status'],
        'patient_checked' => $appointment['status'] === 'completed',
        'appointment_at' => pc_iso($appointment['appointment_at']),
        'service_type' => $appointment['service_type'],
        'clinic_slug' => $appointment['clinic_slug'],
    ];
}

function pc_appointment_slot_info(PDO $db, string $clinicId, DateTimeImmutable $local, ?string $excludeId = null): array
{
    if (!in_array((int)$local->format('i'), [0, 30], true) || $local->format('s') !== '00') {
        throw new ApiError('Choose an available 30-minute appointment time.');
    }
    $scheduleQuery = $db->prepare(
        'SELECT opens_at, closes_at FROM clinic_schedules
         WHERE clinic_id = ? AND day_of_week = ? AND is_active = 1'
    );
    $scheduleQuery->execute([$clinicId, (int)$local->format('N')]);
    $schedule = $scheduleQuery->fetch();
    $startLocal = $local->setTime((int)$local->format('H'), (int)$local->format('i'), 0);
    $endLocal = $startLocal->modify('+30 minutes');
    if (
        !$schedule
        || $startLocal->format('H:i:s') < $schedule['opens_at']
        || $endLocal->format('H:i:s') > $schedule['closes_at']
    ) {
        throw new ApiError('This clinic is not scheduled for the selected day or time.'.$startLocal.$endLocal." ".$schedule['opens_at']);
    }
    $startUtc = $startLocal->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    $endUtc = $endLocal->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    $blockQuery = $db->prepare(
        'SELECT id FROM appointment_blocks
         WHERE (clinic_id = ? OR clinic_id IS NULL)
           AND starts_at < ? AND ends_at > ? LIMIT 1'
    );
    $blockQuery->execute([$clinicId, $endUtc, $startUtc]);
    if ($blockQuery->fetchColumn()) {
        throw new ApiError('Appointments are blocked for this clinic during the selected time.', 409);
    }
    $sql = "SELECT COUNT(*) FROM appointments
            WHERE clinic_id = ? AND appointment_at >= ? AND appointment_at < ?
              AND status IN ('confirmed', 'completed', 'no_show')";
    $params = [$clinicId, $startUtc, $endUtc];
    if ($excludeId !== null) {
        $sql .= ' AND id <> ?';
        $params[] = $excludeId;
    }
    $countQuery = $db->prepare($sql);
    $countQuery->execute($params);
    return [
        'start_local' => $startLocal,
        'end_local' => $endLocal,
        'start_utc' => $startUtc,
        'end_utc' => $endUtc,
        'booked' => (int)$countQuery->fetchColumn(),
    ];
}

function pc_appointment_slots(PDO $db, string $clinicSlug, string $dateValue): never
{
    $clinicQuery = $db->prepare('SELECT id FROM clinics WHERE slug = ? AND is_active = 1');
    $clinicQuery->execute([$clinicSlug]);
    $clinicId = $clinicQuery->fetchColumn();
    if (!$clinicId) {
        throw new ApiError('This clinic is not available for online booking.', 404);
    }
    $goa = new DateTimeZone('Asia/Kolkata');
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $dateValue, $goa);
    if (!$date || $date->format('Y-m-d') !== $dateValue || $date->format('Y-m-d') < (new DateTimeImmutable('today', $goa))->format('Y-m-d')) {
        throw new ApiError('Choose a valid date today or later.');
    }
    $scheduleQuery = $db->prepare(
        'SELECT opens_at, closes_at FROM clinic_schedules
         WHERE clinic_id = ? AND day_of_week = ? AND is_active = 1'
    );
    $scheduleQuery->execute([$clinicId, (int)$date->format('N')]);
    $schedule = $scheduleQuery->fetch();
    $slots = [];
    if ($schedule) {
        $start = new DateTimeImmutable($date->format('Y-m-d') . ' ' . $schedule['opens_at'], $goa);
        $close = new DateTimeImmutable($date->format('Y-m-d') . ' ' . $schedule['closes_at'], $goa);
        $now = new DateTimeImmutable('now', $goa);
        while ($start->modify('+30 minutes') <= $close) {
            $end = $start->modify('+30 minutes');
            if ($start > $now) {
                $startUtc = $start->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
                $endUtc = $end->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
                $blockedQuery = $db->prepare(
                    'SELECT id FROM appointment_blocks
                     WHERE (clinic_id = ? OR clinic_id IS NULL)
                       AND starts_at < ? AND ends_at > ? LIMIT 1'
                );
                $blockedQuery->execute([$clinicId, $endUtc, $startUtc]);
                if ($blockedQuery->fetchColumn()) {
                    $slots[] = [
                        'appointment_at' => $startUtc,
                        'start' => $start->format('g:i A'),
                        'end' => $end->format('g:i A'),
                        'booked' => 0,
                        'available' => 0,
                        'blocked' => true,
                    ];
                    $start = $end;
                    continue;
                }
                try {
                    $info = pc_appointment_slot_info($db, (string)$clinicId, $start);
                } catch (ApiError $error) {
                    if ($error->getMessage() === 'Appointments are blocked for this clinic during the selected time.') {
                        $start = $end;
                        continue;
                    }
                    throw $error;
                }
                $slots[] = [
                    'appointment_at' => $info['start_local']->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z'),
                    'start' => $start->format('g:i A'),
                    'end' => $end->format('g:i A'),
                    'booked' => $info['booked'],
                    'available' => max(0, 2 - $info['booked']),
                    'blocked' => false,
                ];
            }
            $start = $end;
        }
    }
    pc_json(['slots' => $slots]);
}

function pc_promote_appointment_waitlist(PDO $db, string $clinicId, string $appointmentAt): void
{
    $countQuery = $db->prepare(
        "SELECT COUNT(*) FROM appointments
         WHERE clinic_id = ? AND appointment_at = ?
           AND status IN ('confirmed', 'completed', 'no_show')"
    );
    $countQuery->execute([$clinicId, $appointmentAt]);
    while ((int)$countQuery->fetchColumn() < 2) {
        $nextQuery = $db->prepare(
            "SELECT id, patient_id, created_by, service_type, email_reminder
             FROM appointment_waitlist
             WHERE clinic_id = ? AND appointment_at = ? AND status = 'queued'
             ORDER BY created_at, id LIMIT 1 FOR UPDATE"
        );
        $nextQuery->execute([$clinicId, $appointmentAt]);
        $next = $nextQuery->fetch();
        if (!$next) {
            return;
        }
        $appointmentId = pc_uuid();
        $db->prepare(
            'INSERT INTO appointments (id, clinic_id, patient_id, created_by, appointment_at, service_type, email_reminder)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $appointmentId,
            $clinicId,
            $next['patient_id'],
            $next['created_by'],
            $appointmentAt,
            $next['service_type'],
            $next['email_reminder'],
        ]);
        if ((int)$next['email_reminder'] === 1) {
            $reminderAt = (new DateTimeImmutable($appointmentAt, new DateTimeZone('UTC')))->modify('-24 hours');
            $now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
            if ($reminderAt < $now) {
                $reminderAt = $now;
            }
            $db->prepare(
                'INSERT INTO appointment_email_reminders (id, appointment_id, scheduled_for) VALUES (?, ?, ?)'
            )->execute([pc_uuid(), $appointmentId, $reminderAt->format('Y-m-d H:i:s')]);
        }
        $db->prepare(
            "UPDATE appointment_waitlist
             SET status = 'booked', booked_appointment_id = ? WHERE id = ?"
        )->execute([$appointmentId, $next['id']]);
        $countQuery->execute([$clinicId, $appointmentAt]);
    }
}

function pc_join_appointment_waitlist(PDO $db, array $user, array $body): never
{
    if ($user['role'] !== 'patient') {
        throw new ApiError('Patient sign-in is required to join an appointment waitlist.', 403);
    }
    $name = pc_required($body, 'patient_name', 120);
    if (mb_strlen($name) < 2) {
        throw new ApiError('Enter a patient name between 2 and 120 characters.');
    }
    try {
        $appointmentAt = (new DateTimeImmutable(pc_required($body, 'appointment_at')))->setTimezone(new DateTimeZone('UTC'));
    } catch (Throwable) {
        throw new ApiError('Choose a valid appointment time.');
    }
    if ($appointmentAt <= new DateTimeImmutable('now', new DateTimeZone('UTC'))) {
        throw new ApiError('Choose a future appointment time.');
    }
    $local = $appointmentAt->setTimezone(new DateTimeZone('Asia/Kolkata'));
    $serviceType = (string)($body['service_type'] ?? '');
    if (!in_array($serviceType, ['OPD', 'ENDOSCOPY', 'MINOR_S1', 'MAJOR_S2'], true)) {
        throw new ApiError('Select one of the available appointment services.');
    }
    $relationship = trim((string)($body['relationship'] ?? ''));
    $email = trim((string)($body['email'] ?? ''));
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new ApiError('Enter a valid email address for appointment reminders.');
    }
    $db->beginTransaction();
    try {
        $profileLock = $db->prepare('SELECT phone FROM profiles WHERE user_id = ? FOR UPDATE');
        $profileLock->execute([$user['user_id']]);
        $phone = $profileLock->fetchColumn();
        if (!$phone || $phone !== $user['phone']) {
            throw new ApiError('The mobile number linked to this account could not be found.', 409);
        }
        $clinicQuery = $db->prepare('SELECT id FROM clinics WHERE slug = ? AND is_active = 1 FOR UPDATE');
        $clinicQuery->execute([trim((string)($body['clinic_slug'] ?? ''))]);
        $clinicId = $clinicQuery->fetchColumn();
        if (!$clinicId) {
            throw new ApiError('This clinic is not available for online booking.');
        }
        $slot = pc_appointment_slot_info($db, (string)$clinicId, $local);
        if ($slot['booked'] < 2) {
            throw new ApiError('This time still has space. Book it directly instead of joining the waitlist.', 409);
        }
        $duplicate = $db->prepare(
            "SELECT id FROM appointment_waitlist
             WHERE clinic_id = ? AND appointment_at = ? AND created_by = ? AND status = 'queued' LIMIT 1"
        );
        $duplicate->execute([$clinicId, $slot['start_utc'], $user['user_id']]);
        if ($duplicate->fetchColumn()) {
            throw new ApiError('You are already queued for this appointment time.', 409);
        }
        if ($relationship === '' || strtolower($relationship) === 'self') {
            $patientQuery = $db->prepare(
                "SELECT id FROM patients WHERE phone = ? AND relationship = 'self' ORDER BY created_at LIMIT 1 FOR UPDATE"
            );
            $patientQuery->execute([$phone]);
        } else {
            $patientQuery = $db->prepare(
                'SELECT id FROM patients WHERE phone = ? AND full_name = ? AND relationship = ? ORDER BY created_at LIMIT 1 FOR UPDATE'
            );
            $patientQuery->execute([$phone, $name, $relationship]);
        }
        $patientId = $patientQuery->fetchColumn();
        if (!$patientId) {
            $patientId = pc_uuid();
            $db->prepare(
                'INSERT INTO patients (id, patient_code, owner_user_id, created_by, full_name, phone, email, relationship)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([
                $patientId,
                pc_next_code($db, 'patient', 'PS'),
                $user['user_id'],
                $user['user_id'],
                $name,
                $phone,
                $email !== '' ? $email : null,
                $relationship !== '' ? $relationship : 'self',
            ]);
        } elseif ($email !== '') {
            $db->prepare('UPDATE patients SET email = ? WHERE id = ?')->execute([$email, $patientId]);
        }
        $waitlistId = pc_uuid();
        $db->prepare(
            'INSERT INTO appointment_waitlist (id, clinic_id, patient_id, created_by, appointment_at, service_type, email_reminder)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $waitlistId,
            $clinicId,
            $patientId,
            $user['user_id'],
            $slot['start_utc'],
            $serviceType,
            $email !== '' ? 1 : 0,
        ]);
        $db->commit();
        pc_json(['id' => $waitlistId, 'status' => 'queued'], 201);
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $error;
    }
}

function pc_manage_appointment(PDO $db, array $user, string $appointmentId, string $method, array $body): never
{
    pc_staff($user);
    $db->beginTransaction();
    try {
        $appointmentQuery = $db->prepare(
            'SELECT id, clinic_id, patient_id, appointment_at, service_type, status, email_reminder
             FROM appointments WHERE id = ? FOR UPDATE'
        );
        $appointmentQuery->execute([$appointmentId]);
        $appointment = $appointmentQuery->fetch();
        if (!$appointment || ($method === 'PATCH' && $appointment['status'] !== 'confirmed')) {
            throw new ApiError($method === 'DELETE' ? 'This appointment could not be found.' : 'Only a confirmed appointment can be edited.', 409);
        }
        if ($method === 'DELETE') {
            $db->prepare("UPDATE appointments SET status = 'cancelled' WHERE id = ?")->execute([$appointmentId]);
            $db->prepare(
                "UPDATE appointment_email_reminders SET status = 'cancelled'
                 WHERE appointment_id = ? AND status IN ('pending', 'failed')"
            )->execute([$appointmentId]);
            pc_promote_appointment_waitlist($db, $appointment['clinic_id'], $appointment['appointment_at']);
            $db->commit();
            pc_json(['ok' => true]);
        }
        try {
            $newAppointment = (new DateTimeImmutable(pc_required($body, 'appointment_at')))
                ->setTimezone(new DateTimeZone('UTC'));
        } catch (Throwable) {
            throw new ApiError('Choose a valid appointment date and time.');
        }
        if ($newAppointment <= new DateTimeImmutable('now', new DateTimeZone('UTC'))) {
            throw new ApiError('Appointments must be moved to a future date and time.');
        }
        $clinicSlug = trim((string)($body['clinic_slug'] ?? ''));
        if ($clinicSlug === '') {
            $clinicQuery = $db->prepare('SELECT slug FROM clinics WHERE id = ?');
            $clinicQuery->execute([$appointment['clinic_id']]);
            $clinicSlug = (string)$clinicQuery->fetchColumn();
        }
        $clinicQuery = $db->prepare('SELECT id FROM clinics WHERE slug = ? AND is_active = 1 FOR UPDATE');
        $clinicQuery->execute([$clinicSlug]);
        $clinicId = $clinicQuery->fetchColumn();
        if (!$clinicId) {
            throw new ApiError('The selected clinic is not available.', 404);
        }
        $serviceType = (string)($body['service_type'] ?? $appointment['service_type']);
        if (!in_array($serviceType, ['OPD', 'ENDOSCOPY', 'MINOR_S1', 'MAJOR_S2'], true)) {
            throw new ApiError('Select one of the available appointment services.');
        }
        $local = $newAppointment->setTimezone(new DateTimeZone('Asia/Kolkata'));
        $slot = pc_appointment_slot_info($db, (string)$clinicId, $local, $appointmentId);
        if ($slot['booked'] >= 2) {
            throw new ApiError('This appointment time is full. Choose another available time.', 409);
        }
        $db->prepare(
            'UPDATE appointments SET clinic_id = ?, appointment_at = ?, service_type = ? WHERE id = ?'
        )->execute([$clinicId, $slot['start_utc'], $serviceType, $appointmentId]);
        if ($appointment['clinic_id'] !== $clinicId || $appointment['appointment_at'] !== $slot['start_utc']) {
            $db->prepare(
                "UPDATE appointment_email_reminders SET status = 'cancelled'
                 WHERE appointment_id = ? AND status IN ('pending', 'failed')"
            )->execute([$appointmentId]);
            if ((int)$appointment['email_reminder'] === 1) {
                $reminderAt = (new DateTimeImmutable($slot['start_utc'], new DateTimeZone('UTC')))->modify('-24 hours');
                $now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
                if ($reminderAt < $now) {
                    $reminderAt = $now;
                }
                $db->prepare(
                    'INSERT INTO appointment_email_reminders (id, appointment_id, scheduled_for) VALUES (?, ?, ?)'
                )->execute([pc_uuid(), $appointmentId, $reminderAt->format('Y-m-d H:i:s')]);
            }
            pc_promote_appointment_waitlist($db, $appointment['clinic_id'], $appointment['appointment_at']);
        }
        $db->commit();
        pc_json(['ok' => true]);
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $error;
    }
}

function pc_appointment_blocks(PDO $db, array $user, string $method, string $id, array $body): never
{
    pc_staff($user);
    if ($method === 'GET') {
        $query = $db->query(
            "SELECT b.id, b.clinic_id, c.name AS clinic_name, b.starts_at, b.ends_at, b.reason
             FROM appointment_blocks b
             LEFT JOIN clinics c ON c.id = b.clinic_id
             WHERE b.ends_at > UTC_TIMESTAMP()
             ORDER BY b.starts_at ASC LIMIT 100"
        );
        $rows = $query->fetchAll();
        foreach ($rows as &$row) {
            $row['starts_at'] = pc_iso($row['starts_at']);
            $row['ends_at'] = pc_iso($row['ends_at']);
        }
        unset($row);
        pc_json(['blocks' => $rows]);
    }
    if ($method === 'DELETE') {
        $statement = $db->prepare('DELETE FROM appointment_blocks WHERE id = ?');
        $statement->execute([$id]);
        if ($statement->rowCount() !== 1) {
            throw new ApiError('This appointment block could not be removed.', 404);
        }
        pc_json(['ok' => true]);
    }
    if ($method !== 'POST') {
        throw new ApiError('Appointment block method not supported.', 405);
    }
    $start = new DateTimeImmutable(pc_required($body, 'starts_at'), new DateTimeZone('UTC'));
    $end = new DateTimeImmutable(pc_required($body, 'ends_at'), new DateTimeZone('UTC'));
    if ($end <= $start || $start <= new DateTimeImmutable('now', new DateTimeZone('UTC'))) {
        throw new ApiError('Choose a future block with an end time after its start.');
    }
    $clinicId = null;
    $clinicSlug = trim((string)($body['clinic_slug'] ?? ''));
    if ($clinicSlug !== '') {
        $clinicQuery = $db->prepare('SELECT id FROM clinics WHERE slug = ? AND is_active = 1');
        $clinicQuery->execute([$clinicSlug]);
        $clinicId = $clinicQuery->fetchColumn();
        if (!$clinicId) {
            throw new ApiError('The selected clinic is not available.', 404);
        }
    }
    $reason = trim((string)($body['reason'] ?? ''));
    if (mb_strlen($reason) > 160) {
        throw new ApiError('The block reason is too long.');
    }
    $db->prepare(
        'INSERT INTO appointment_blocks (id, clinic_id, starts_at, ends_at, reason, created_by)
         VALUES (?, ?, ?, ?, ?, ?)'
    )->execute([
        pc_uuid(), $clinicId, $start->format('Y-m-d H:i:s'), $end->format('Y-m-d H:i:s'),
        $reason !== '' ? $reason : null, $user['user_id'],
    ]);
    pc_json(['ok' => true], 201);
}

function pc_normalize_patient_phone(string $phone): ?string
{
    if (trim($phone) === '') {
        return null;
    }
    $digits = preg_replace('/\D+/', '', $phone) ?? '';
    if (strlen($digits) === 10) {
        $digits = '91' . $digits;
    }
    if (strlen($digits) < 8 || strlen($digits) > 15) {
        throw new ApiError('Enter a valid patient mobile number with country code.');
    }
    return '+' . $digits;
}

function pc_optional_measurement(mixed $value, string $label, float $maximum): ?float
{
    if ($value === null || trim((string)$value) === '') {
        return null;
    }
    if (!is_numeric($value) || (float)$value <= 0 || (float)$value > $maximum) {
        throw new ApiError("Enter a valid {$label}.");
    }
    return round((float)$value, 2);
}

function pc_optional_age(mixed $value): ?int
{
    if ($value === null || trim((string)$value) === '') {
        return null;
    }
    $age = filter_var($value, FILTER_VALIDATE_INT);
    if ($age === false || $age < 0 || $age > 120) {
        throw new ApiError('Enter a whole-number age between 0 and 120 years.');
    }
    return $age;
}

function pc_validate_birth_date(string $birthDate): ?string
{
    if ($birthDate === '') {
        return null;
    }
    $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $birthDate);
    if (!$parsed || $parsed->format('Y-m-d') !== $birthDate
        || $parsed > new DateTimeImmutable('today', new DateTimeZone('Asia/Kolkata'))) {
        throw new ApiError('Enter a real date of birth as YYYY-MM-DD, not in the future.');
    }
    return $birthDate;
}

function pc_medipoly_callback_url(array $config): string
{
    $secret = (string)($config['medipoly_callback_secret'] ?? '');
    if (strlen($secret) < 32 || str_starts_with($secret, 'REPLACE_')) {
        throw new RuntimeException('Medipoly callback secret is not configured.');
    }

    $parts = parse_url((string)($config['api_base_url'] ?? ''));
    if (!$parts || ($parts['scheme'] ?? '') !== 'https' || empty($parts['host'])) {
        throw new RuntimeException('The secure API base URL is not configured for Medipoly callbacks.');
    }
    $callbackUrl = 'https://' . $parts['host']
        . (isset($parts['port']) ? ':' . $parts['port'] : '')
        . ($parts['path'] ?? '/');
    $query = [];
    if (isset($parts['query'])) {
        parse_str($parts['query'], $query);
    }
    $query['action'] = 'medipoly-callback';
    $query['key'] = $secret;
    return $callbackUrl . '?' . http_build_query($query);
}

function pc_medipoly_schema_ready(PDO $db): bool
{
    $columns = $db->query('SHOW COLUMNS FROM appointments')->fetchAll(PDO::FETCH_COLUMN);
    $requiredColumns = [
        'medipoly_appointment_id',
        'medipoly_patient_id',
        'medipoly_token_no',
        'medipoly_sync_status',
        'medipoly_sync_message',
        'medipoly_callback_updated_at',
    ];
    if (array_diff($requiredColumns, $columns)) {
        return false;
    }
    $indexes = $db->query("SHOW INDEX FROM appointments WHERE Key_name = 'appointments_medipoly_id_unique'")
        ->fetchAll(PDO::FETCH_ASSOC);
    return count($indexes) > 0;
}

function pc_medipoly_booking_result(
    array $config,
    string $appointmentId,
    string $patientName,
    string $phone,
    DateTimeImmutable $localAppointment,
    string $clinicName
): array
{
    $endpoint = trim((string)($config['medipoly_api_url'] ?? ''));
    $doctorName = trim((string)($config['medipoly_doctor_name'] ?? ''));
    $callbackSecret = (string)($config['medipoly_callback_secret'] ?? '');
    $failed = static fn(string $message): array => ['status' => 'failed', 'message' => mb_substr($message, 0, 500)];
    if (filter_var($endpoint, FILTER_VALIDATE_URL) === false
        || parse_url($endpoint, PHP_URL_SCHEME) !== 'https'
        || $doctorName === ''
        || str_starts_with($doctorName, 'REPLACE_')
        || strlen($callbackSecret) < 32
        || str_starts_with($callbackSecret, 'REPLACE_')) {
        return $failed('The external booking provider is not configured. Please contact the clinic.');
    }
    if (!function_exists('curl_init')) {
        error_log('External clinic booking failed: PHP cURL is unavailable.');
        return $failed('The external booking connection is unavailable. Please contact the clinic to verify your appointment.');
    }
    try {
        $payload = json_encode([
            'patient_name' => $patientName,
            'mobile_no' => preg_replace('/\D+/', '', $phone) ?? '',
            'doctor_name' => $doctorName,
            'appointment_date' => $localAppointment->format('Y-m-d'),
            'appointment_time' => $localAppointment->format('g:i A'),
            'priority' => 'Normal',
            'remarks' => 'Booked via ' . $clinicName . '. Reference: ' . $appointmentId,
            'callback_url' => pc_medipoly_callback_url($config),
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $request = curl_init($endpoint);
        if ($request === false) {
            throw new RuntimeException('Could not initialize the Medipoly request.');
        }
        $optionsSet = curl_setopt_array($request, [
            CURLOPT_POST => true,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json'],
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT => 15,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
        ]);
        if (!$optionsSet) {
            $curlError = curl_error($request);
            curl_close($request);
            throw new RuntimeException('Could not configure the Medipoly request: ' . $curlError);
        }
        $responseBody = curl_exec($request);
        $curlError = curl_error($request);
        $httpStatus = (int)curl_getinfo($request, CURLINFO_HTTP_CODE);
        curl_close($request);
        if (!is_string($responseBody)) {
            error_log('External clinic booking transport failed: ' . $curlError);
            return $failed('The external booking server could not be reached. Your appointment is saved; please contact the clinic to verify the external booking.');
        }
        $response = json_decode($responseBody, true);
        if ($httpStatus < 200 || $httpStatus >= 300 || !is_array($response)) {
            $messageValue = is_array($response) ? ($response['error'] ?? $response['message'] ?? '') : '';
            $message = is_string($messageValue) || is_int($messageValue) ? (string)$messageValue : '';
            return $failed($message !== ''
                ? $message
                : 'The external booking server returned an invalid response (HTTP ' . $httpStatus . ').');
        }

        $externalId = $response['appointment_id'] ?? null;
        $responseStatus = $response['status'] ?? null;
        if (!is_string($responseStatus) || strtolower($responseStatus) !== 'success'
            || (!is_string($externalId) && !is_int($externalId))
            || trim((string)$externalId) === ''
            || strlen((string)$externalId) > 64) {
            $messageValue = $response['error'] ?? $response['message'] ?? '';
            $message = is_string($messageValue) || is_int($messageValue) ? (string)$messageValue : '';
            return $failed($message !== '' ? $message : 'The external booking server did not confirm the appointment.');
        }
        $token = $response['token_no'] ?? null;
        $externalPatientId = $response['patient_id'] ?? null;
        $responseMessage = $response['message'] ?? null;
        return [
            'status' => 'success',
            'appointment_id' => (string)$externalId,
            'token_no' => is_string($token) || is_int($token) ? mb_substr((string)$token, 0, 32) : null,
            'patient_id' => is_string($externalPatientId) || is_int($externalPatientId)
                ? mb_substr((string)$externalPatientId, 0, 64)
                : null,
            'message' => mb_substr(
                is_string($responseMessage) || is_int($responseMessage)
                    ? (string)$responseMessage
                    : 'Appointment created at the external clinic.',
                0,
                500
            ),
        ];
    } catch (Throwable $error) {
        error_log('External clinic booking failed: ' . $error->getMessage());
        return $failed('The external booking connection failed. Your appointment is saved; please contact the clinic to verify the external booking.');
    }
}

function pc_medipoly_callback(PDO $db, array $config): never
{
    $secret = (string)($config['medipoly_callback_secret'] ?? '');
    $providedSecret = $_GET['key'] ?? '';
    if (strlen($secret) < 32 || str_starts_with($secret, 'REPLACE_')) {
        throw new ApiError('The Medipoly callback is not configured.', 503);
    }
    if (!is_string($providedSecret) || !hash_equals($secret, $providedSecret)) {
        throw new ApiError('The callback credentials are invalid.', 401);
    }
    if (!pc_medipoly_schema_ready($db)) {
        throw new ApiError('The external booking database migration has not been applied.', 503);
    }

    $body = pc_body();
    $externalId = $body['appointment_id'] ?? null;
    if ((!is_string($externalId) && !is_int($externalId)) || trim((string)$externalId) === '' || strlen((string)$externalId) > 64) {
        throw new ApiError('A valid Medipoly appointment_id is required.');
    }
    $callbackStatus = $body['status'] ?? null;
    if (!is_string($callbackStatus)) {
        throw new ApiError('The callback status must be Completed or Cancelled.');
    }
    $status = strtolower(trim($callbackStatus));
    if (!in_array($status, ['completed', 'cancelled'], true)) {
        throw new ApiError('The callback status must be Completed or Cancelled.');
    }

    $db->beginTransaction();
    try {
        $find = $db->prepare('SELECT id FROM appointments WHERE medipoly_appointment_id = ? FOR UPDATE');
        $find->execute([(string)$externalId]);
        $appointmentId = $find->fetchColumn();
        if (!$appointmentId) {
            throw new ApiError('The linked appointment was not found.', 404);
        }
        $db->prepare(
            'UPDATE appointments SET status = ?, medipoly_callback_updated_at = UTC_TIMESTAMP() WHERE id = ?'
        )->execute([$status, $appointmentId]);
        if ($status === 'cancelled') {
            $db->prepare(
                "UPDATE appointment_email_reminders SET status = 'cancelled'
                 WHERE appointment_id = ? AND status IN ('pending', 'processing')"
            )->execute([$appointmentId]);
        }
        $db->commit();
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $error;
    }
    pc_json(['ok' => true, 'status' => $status]);
}

function pc_create_patient(PDO $db, array $user, array $body): never
{
    pc_staff($user);
    $name = trim((string)($body['full_name'] ?? ''));
    if (mb_strlen($name) < 2 || mb_strlen($name) > 120) {
        throw new ApiError('Enter a patient name between 2 and 120 characters.');
    }
    $phone = pc_normalize_patient_phone((string)($body['phone'] ?? ''));
    $email = trim((string)($body['email'] ?? ''));
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new ApiError('Enter a valid patient email address.');
    }
    $birthDate = pc_validate_birth_date(trim((string)($body['date_of_birth'] ?? '')));
    $age = pc_optional_age($body['age_years'] ?? null);
    $height = pc_optional_measurement($body['height_cm'] ?? null, 'height in centimetres', 300);
    $weight = pc_optional_measurement($body['weight_kg'] ?? null, 'weight in kilograms', 700);
    $clinicQuery = $db->prepare('SELECT id FROM clinics WHERE slug = ? AND is_active = 1');
    $clinicQuery->execute([trim((string)($body['clinic_slug'] ?? ''))]);
    $clinicId = $clinicQuery->fetchColumn();
    if (!$clinicId) {
        throw new ApiError('Select an active clinic for this patient.');
    }
    $isRelative = filter_var($body['is_relative'] ?? false, FILTER_VALIDATE_BOOLEAN);
    $relationship = trim((string)($body['relationship'] ?? 'self'));
    if ($isRelative && ($relationship === '' || strtolower($relationship) === 'self')) {
        throw new ApiError('Enter the relationship for this family member.');
    }

    $db->beginTransaction();
    try {
        if (!$isRelative && $phone !== null) {
            $existing = $db->prepare(
                "SELECT id, patient_code FROM patients WHERE phone = ? AND relationship = 'self'
                 ORDER BY created_at LIMIT 1 FOR UPDATE"
            );
            $existing->execute([$phone]);
            $patient = $existing->fetch();
            if ($patient) {
                $db->prepare(
                    'UPDATE patients SET full_name = ?, email = COALESCE(?, email), date_of_birth = COALESCE(?, date_of_birth),
                     age_years = COALESCE(?, age_years),
                     clinic_id = COALESCE(clinic_id, ?), height_cm = COALESCE(?, height_cm),
                     weight_kg = COALESCE(?, weight_kg)
                     WHERE id = ?'
                )->execute([$name, $email ?: null, $birthDate, $age, $clinicId, $height, $weight, $patient['id']]);
                $db->commit();
                pc_json([
                    'id' => $patient['id'],
                    'patient_code' => $patient['patient_code'],
                    'existing' => true,
                ], 200);
            }
        }

        $id = pc_uuid();
        $patientCode = pc_next_code($db, 'patient', 'PS');
        $db->prepare(
            'INSERT INTO patients
             (id, patient_code, clinic_id, created_by, full_name, phone, email, relationship,
              date_of_birth, age_years, height_cm, weight_kg)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $id,
            $patientCode,
            $clinicId,
            $user['user_id'],
            $name,
            $phone,
            $email ?: null,
            $isRelative ? $relationship : 'self',
            $birthDate,
            $age,
            $height,
            $weight,
        ]);
        $db->commit();
        pc_json(['id' => $id, 'patient_code' => $patientCode, 'existing' => false], 201);
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $error;
    }
}

function pc_book_appointment(PDO $db, ?array $user, array $config, array $body): array
{
    $name = pc_required($body, 'patient_name', 120);
    if (mb_strlen($name) < 2) {
        throw new ApiError('Enter a patient name between 2 and 120 characters.');
    }
    $phoneInput = trim((string)($body['phone'] ?? ($user['phone'] ?? '')));
    $phone = $phoneInput === '' ? null : pc_normalize_auth_phone($phoneInput);
    if ($phoneInput !== '' && $phone === null) {
        throw new ApiError('Enter a valid mobile number for the appointment.');
    }
    if (empty($body['appointment_at'])) {
        throw new ApiError('Choose an appointment date and time.');
    }
    try {
        $appointment = (new DateTimeImmutable((string)$body['appointment_at']))
            ->setTimezone(new DateTimeZone('UTC'));
    } catch (Throwable) {
        throw new ApiError('Choose a valid appointment date and time.');
    }
    if ($appointment <= new DateTimeImmutable('now', new DateTimeZone('UTC'))) {
        throw new ApiError('Appointments must be booked for a future date and time.');
    }
    $local = $appointment->setTimezone(new DateTimeZone('Asia/Kolkata'));
    $db->beginTransaction();
    try {
        $verifiedPhone = $phone;
        if ($user) {
            $profileLock = $db->prepare('SELECT phone FROM profiles WHERE user_id = ? FOR UPDATE');
            $profileLock->execute([$user['user_id']]);
            $verifiedPhone = $profileLock->fetchColumn();
            if (!$verifiedPhone || $verifiedPhone !== $user['phone']) {
                throw new ApiError('The mobile number linked to this account could not be found.', 409);
            }
        }
        $clinicStatement = $db->prepare('SELECT * FROM clinics WHERE slug = ? AND is_active = 1 FOR UPDATE');
        $clinicStatement->execute([(string)($body['clinic_slug'] ?? '')]);
        $clinic = $clinicStatement->fetch();
        if (!$clinic) {
            throw new ApiError('This clinic is not available for online booking.');
        }
        $serviceType = (string)($body['service_type'] ?? '');
        if (!in_array($serviceType, ['OPD', 'ENDOSCOPY', 'MINOR_S1', 'MAJOR_S2'], true)) {
            throw new ApiError('Select one of the available appointment services.');
        }
        $slot = pc_appointment_slot_info($db, (string)$clinic['id'], $local);
        if ($slot['booked'] >= 2) {
            throw new ApiError('This appointment time is full. Please choose another time.', 409);
        }
        $email = trim((string)($body['email'] ?? ''));
        if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new ApiError('Enter a valid email address for appointment reminders.');
        }
        $relationship = trim((string)($body['relationship'] ?? ''));
        $patientId = null;
        if ($verifiedPhone !== null) {
            if ($relationship === '' || strtolower($relationship) === 'self') {
                $findPatient = $db->prepare(
                    "SELECT id FROM patients WHERE phone = ? AND relationship = 'self'
                     ORDER BY created_at LIMIT 1 FOR UPDATE"
                );
                $findPatient->execute([$verifiedPhone]);
            } else {
                $findPatient = $db->prepare(
                    'SELECT id FROM patients WHERE phone = ? AND full_name = ? AND relationship = ?
                     ORDER BY created_at LIMIT 1 FOR UPDATE'
                );
                $findPatient->execute([$verifiedPhone, $name, $relationship]);
            }
            $patientId = $findPatient->fetchColumn();
        }
        if (!$patientId) {
            $patientId = pc_uuid();
            $db->prepare(
                'INSERT INTO patients (id, patient_code, owner_user_id, created_by, full_name, phone, email, relationship)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([
                $patientId,
                pc_next_code($db, 'patient', 'PS'),
            $user['user_id'] ?? null,
            $user['user_id'] ?? null,
                $name,
                $verifiedPhone,
                $email !== '' ? $email : null,
                $relationship !== '' ? $relationship : 'self',
            ]);
        } elseif ($email !== '') {
            $db->prepare('UPDATE patients SET email = ? WHERE id = ?')->execute([$email, $patientId]);
        }
        $appointmentId = pc_uuid();
        $db->prepare(
            'INSERT INTO appointments (id, clinic_id, patient_id, created_by, appointment_at, service_type, email_reminder)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $appointmentId,
            $clinic['id'],
            $patientId,
            $user['user_id'] ?? null,
            $slot['start_utc'],
            $serviceType,
            $email !== '' ? 1 : 0,
        ]);
        if ($email !== '') {
            $reminderId = pc_uuid();
            $scheduled = $appointment->modify('-24 hours');
            $now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
            if ($scheduled < $now) {
                $scheduled = $now;
            }
            $db->prepare(
                'INSERT INTO appointment_email_reminders (id, appointment_id, scheduled_for)
                 VALUES (?, ?, ?)'
            )->execute([$reminderId, $appointmentId, $scheduled->format('Y-m-d H:i:s')]);
        }
        $db->commit();
        $medipoly = null;
        if ($clinic['slug'] === 'medicare') {
            if (!pc_medipoly_schema_ready($db)) {
                $medipoly = [
                    'status' => 'failed',
                    'message' => 'The external booking database migration is required before bookings can be sent.',
                ];
            } else {
                $medipoly = pc_medipoly_booking_result(
                    $config,
                    $appointmentId,
                    $name,
                    $verifiedPhone ?? '',
                    $local,
                    (string)$clinic['name']
                );
                $db->prepare(
                    'UPDATE appointments
                     SET medipoly_appointment_id = ?, medipoly_patient_id = ?, medipoly_token_no = ?,
                         medipoly_sync_status = ?, medipoly_sync_message = ?
                     WHERE id = ?'
                )->execute([
                    $medipoly['status'] === 'success' ? $medipoly['appointment_id'] : null,
                    $medipoly['status'] === 'success' ? $medipoly['patient_id'] : null,
                    $medipoly['status'] === 'success' ? $medipoly['token_no'] : null,
                    $medipoly['status'] === 'success' ? 'synced' : 'failed',
                    $medipoly['message'],
                    $appointmentId,
                ]);
            }
        }
        return ['id' => $appointmentId, 'patient_id' => $patientId, 'medipoly' => $medipoly];
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $error;
    }
}

function pc_create_record(PDO $db, array $user, array $body): never
{
    pc_staff($user);
    $name = trim((string)($body['patient_name'] ?? ''));
    $phone = trim((string)($body['patient_phone'] ?? ''));
    $complaint = trim((string)($body['chief_complaint'] ?? ''));
    if (mb_strlen($complaint) > 2000) {
        throw new ApiError('The chief complaint is too long.');
    }
    $amount = $body['fee_amount'] ?? null;
    if ($amount !== null && (!is_numeric($amount) || (float)$amount < 0)) {
        throw new ApiError('The bill amount cannot be negative.');
    }
    $height = pc_optional_measurement($body['height_cm'] ?? null, 'height in centimetres', 300);
    $weight = pc_optional_measurement($body['weight_kg'] ?? null, 'weight in kilograms', 700);
    $discountAmount = $body['discount_amount'] ?? 0;
    if (!is_numeric($discountAmount) || (float)$discountAmount < 0) {
        throw new ApiError('Enter a valid non-negative discount amount.');
    }
    $paidAmount = $body['amount_paid'] ?? null;
    if ($paidAmount !== null && (!is_numeric($paidAmount) || (float)$paidAmount < 0)) {
        throw new ApiError('Enter a valid non-negative amount received.');
    }
    $payment = (string)($body['payment_status'] ?? 'pending');
    if (!in_array($payment, ['pending', 'paid'], true)) {
        throw new ApiError('Choose whether the bill is pending or paid.');
    }
    $paymentMode = trim((string)($body['payment_mode'] ?? ''));
    $paymentDate = null;
    if ($payment === 'paid') {
        if ($amount === null || (float)$amount <= 0) {
            throw new ApiError('Enter the bill amount for a paid visit.');
        }
        if (!in_array($paymentMode, ['cash', 'online'], true)) {
            throw new ApiError('Choose cash or online as the payment mode.');
        }
        try {
            $paymentDate = (new DateTimeImmutable(pc_required($body, 'payment_date', 40)))
                ->setTimezone(new DateTimeZone('UTC'))
                ->format('Y-m-d H:i:s');
        } catch (Throwable) {
            throw new ApiError('Enter a valid payment date.');
        }
    } else {
        $amount = null;
        $discountAmount = 0;
        $paidAmount = null;
    }
    $caseTypeId = filter_var($body['case_type_id'] ?? null, FILTER_VALIDATE_INT);
    $caseCategory = trim((string)($body['case_category'] ?? ''));
    if ($caseTypeId === false || $caseTypeId === null || $caseTypeId < 1
        || !in_array($caseCategory, ['consultation', 'procedures', 'surgeries'], true)) {
        throw new ApiError('Choose a visit category and case type.');
    }
    $caseTypeQuery = $db->prepare(
        'SELECT id FROM case_types WHERE id = ? AND category = ? AND is_active = 1'
    );
    $caseTypeQuery->execute([$caseTypeId, $caseCategory]);
    if (!$caseTypeQuery->fetchColumn()) {
        throw new ApiError('The selected visit case type is unavailable.');
    }
    if (empty($body['visited_at'])) {
        throw new ApiError('Enter a valid visit date and time.');
    }
    try {
        $visitedAt = (new DateTimeImmutable((string)($body['visited_at'] ?? '')))
            ->setTimezone(new DateTimeZone('UTC'));
    } catch (Throwable) {
        throw new ApiError('Enter a valid visit date and time.');
    }
    $clinicStatement = $db->prepare(
        'SELECT id, default_fee, default_discount_percent, doctor_percentage
         FROM clinics WHERE slug = ? AND is_active = 1'
    );
    $clinicStatement->execute([(string)($body['clinic_slug'] ?? '')]);
    $clinic = $clinicStatement->fetch();
    if (!$clinic) {
        throw new ApiError('Select an active clinic for this patient record.');
    }
    $clinicId = $clinic['id'];
    $grossAmount = $amount === null ? 0.0 : (float)$amount;
    $discount = (float)$discountAmount;
    if ($payment === 'paid' && !isset($body['discount_amount'])) {
        $discount = round($grossAmount * (float)$clinic['default_discount_percent'] / 100, 2);
    }
    if ($discount > $grossAmount) {
        throw new ApiError('The discount cannot be greater than the total bill.');
    }
    $netAmount = round($grossAmount - $discount, 2);
    $received = $paidAmount === null
        ? ($payment === 'paid' ? $netAmount : 0.0)
        : (float)$paidAmount;
    if ($received > $netAmount) {
        throw new ApiError('The amount received cannot be greater than the discounted total.');
    }
    if ($payment === 'paid' && abs($received - $netAmount) > 0.009) {
        throw new ApiError('A paid visit must record the full payment amount.');
    }
    $balance = round($netAmount - $received, 2);
    $doctorPercentage = (float)$clinic['doctor_percentage'];
    $doctorShare = round($netAmount * $doctorPercentage / 100, 2);
    $db->beginTransaction();
    try {
        $patientId = trim((string)($body['patient_id'] ?? ''));
        if ($patientId === '') {
            if (mb_strlen($name) < 2 || mb_strlen($name) > 120) {
                throw new ApiError('Enter a patient name between 2 and 120 characters.');
            }
            $phone = pc_normalize_patient_phone($phone);
            $birthDate = pc_validate_birth_date(trim((string)($body['date_of_birth'] ?? '')));
            $isRelative = filter_var($body['is_relative'] ?? false, FILTER_VALIDATE_BOOLEAN);
            $relationship = trim((string)($body['relationship'] ?? 'self'));
            if ($isRelative && ($relationship === '' || strtolower($relationship) === 'self')) {
                throw new ApiError('Enter the relationship for this family member.');
            }
            $existing = false;
            if (!$isRelative && $phone !== null) {
                $findPatient = $db->prepare(
                    "SELECT id, patient_code FROM patients WHERE phone = ? AND relationship = 'self'
                     ORDER BY created_at LIMIT 1 FOR UPDATE"
                );
                $findPatient->execute([$phone]);
                $existing = $findPatient->fetch();
                if ($existing) {
                    $patientId = $existing['id'];
                    $patientCode = $existing['patient_code'];
                    $db->prepare(
                        'UPDATE patients SET full_name = ?, email = COALESCE(?, email), date_of_birth = COALESCE(?, date_of_birth),
                         height_cm = COALESCE(?, height_cm), weight_kg = COALESCE(?, weight_kg)
                         WHERE id = ?'
                    )->execute([
                        $name,
                        trim((string)($body['patient_email'] ?? '')) ?: null,
                        $birthDate,
                        $height,
                        $weight,
                        $patientId,
                    ]);
                }
            }
            if (empty($patientId)) {
                $patientId = pc_uuid();
                $patientCode = pc_next_code($db, 'patient', 'PS');
            }
            $email = trim((string)($body['patient_email'] ?? ''));
            if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                throw new ApiError('Enter a valid patient email address.');
            }
            if (empty($existing) || !empty($isRelative)) {
                $db->prepare(
                    'INSERT INTO patients
                     (id, patient_code, created_by, full_name, phone, email, relationship, date_of_birth, height_cm, weight_kg)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )->execute([
                    $patientId,
                    $patientCode,
                    $user['user_id'],
                    $name,
                    $phone,
                    $email !== '' ? $email : null,
                    $isRelative ? $relationship : 'self',
                    $birthDate,
                    $height,
                    $weight,
                ]);
            }
        } else {
            $patientQuery = $db->prepare('SELECT id, patient_code FROM patients WHERE id = ? FOR UPDATE');
            $patientQuery->execute([$patientId]);
            $existing = $patientQuery->fetch();
            if (!$existing) {
                throw new ApiError('The selected patient record could not be found.', 404);
            }
            $patientCode = $existing['patient_code'];
            $birthDate = pc_validate_birth_date(trim((string)($body['date_of_birth'] ?? '')));
            $db->prepare(
                'UPDATE patients SET date_of_birth = COALESCE(?, date_of_birth),
                 height_cm = COALESCE(?, height_cm), weight_kg = COALESCE(?, weight_kg)
                 WHERE id = ?'
            )->execute([$birthDate, $height, $weight, $patientId]);
        }
        $recordId = pc_uuid();
        $db->prepare(
            'INSERT INTO patient_records
             (id, patient_id, clinic_id, case_type_id, created_by, visited_at, chief_complaint, height_cm, weight_kg,
              history, diagnosis, treatment_plan, clinical_notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $recordId,
            $patientId,
            $clinicId,
            $caseTypeId,
            $user['user_id'],
            $visitedAt->format('Y-m-d H:i:s'),
            $complaint,
            $height,
            $weight,
            trim((string)($body['history'] ?? '')),
            trim((string)($body['diagnosis'] ?? '')),
            trim((string)($body['treatment_plan'] ?? '')),
            trim((string)($body['clinical_notes'] ?? '')),
        ]);
        $invoice = pc_next_code($db, 'invoice', 'PC');
        $db->prepare(
            'INSERT INTO revenue_entries
             (id, invoice_number, clinic_id, patient_id, record_id, entered_by, amount, gross_amount,
              discount_amount, amount_paid, balance_amount, doctor_percentage, doctor_share,
              payment_status, payment_mode, description, paid_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            pc_uuid(),
            $invoice,
            $clinicId,
            $patientId,
            $recordId,
            $user['user_id'],
            number_format($netAmount, 2, '.', ''),
            number_format($grossAmount, 2, '.', ''),
            number_format($discount, 2, '.', ''),
            number_format($received, 2, '.', ''),
            number_format($balance, 2, '.', ''),
            number_format($doctorPercentage, 2, '.', ''),
            number_format($doctorShare, 2, '.', ''),
            $payment,
            $payment === 'paid' ? $paymentMode : null,
            trim((string)($body['fee_description'] ?? '')) ?: 'Consultation',
            $paymentDate,
        ]);
        $db->commit();
        pc_json([
            'patient_id' => $patientId,
            'patient_code' => $patientCode,
            'record_id' => $recordId,
            'bill_created' => true,
        ]);
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $error;
    }
}

function pc_seminar_is_open(array $seminar): bool
{
    $seminarAt = new DateTimeImmutable((string)$seminar['seminar_at'], new DateTimeZone('UTC'));
    return $seminarAt > new DateTimeImmutable('+1 hour', new DateTimeZone('UTC'))
        && (int)$seminar['registration_count'] < (int)$seminar['slots'];
}

function pc_settle_payment(PDO $db, array $user, string $invoiceId, array $body): never
{
    pc_staff($user);
    $amount = $body['amount'] ?? null;
    if (!is_numeric($amount) || !is_finite((float)$amount) || (float)$amount <= 0) {
        throw new ApiError('Enter a payment amount greater than zero.');
    }
    $mode = trim((string)($body['payment_mode'] ?? ''));
    if (!in_array($mode, ['cash', 'online'], true)) {
        throw new ApiError('Choose cash or online as the payment mode.');
    }
    $remarks = trim((string)($body['remarks'] ?? ''));
    if (mb_strlen($remarks) > 500) {
        throw new ApiError('Keep payment remarks to 500 characters or fewer.');
    }
    try {
        $paidAt = (new DateTimeImmutable(pc_required($body, 'payment_date', 40)))
            ->setTimezone(new DateTimeZone('UTC'))
            ->format('Y-m-d H:i:s');
    } catch (Throwable) {
        throw new ApiError('Enter a valid payment date.');
    }

    $db->beginTransaction();
    try {
        $bill = pc_lock_invoice($db, $invoiceId);
        if ($bill['payment_status'] === 'paid') {
            throw new ApiError('This payment has already been marked as paid.', 409);
        }
        $received = round((float)$amount, 2);
        $doctorShare = round($received * (float)$bill['doctor_percentage'] / 100, 2);
        $db->prepare(
            "UPDATE revenue_entries
             SET amount_paid = ?, balance_amount = 0, doctor_share = ?, payment_status = 'paid',
                 payment_mode = ?, paid_at = ?, payment_remarks = ?
             WHERE id = ?"
        )->execute([
            number_format($received, 2, '.', ''),
            number_format($doctorShare, 2, '.', ''),
            $mode,
            $paidAt,
            $remarks !== '' ? $remarks : null,
            $invoiceId,
        ]);
        if ($bill['patient_id'] !== null) {
            $db->prepare(
                "INSERT INTO security_audit_events (actor_id, action, patient_id)
                 VALUES (?, 'payment_settled', ?)"
            )->execute([$user['user_id'], $bill['patient_id']]);
        }
        $db->commit();
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $error;
    }
    pc_json(['ok' => true]);
}

function pc_revert_payment(PDO $db, array $user, string $invoiceId, array $body): never
{
    pc_staff($user);
    $remarks = pc_required($body, 'remarks', 500);
    if (mb_strlen($remarks) < 3) {
        throw new ApiError('Enter a short reason for reverting this payment.');
    }

    $db->beginTransaction();
    try {
        $bill = pc_lock_invoice($db, $invoiceId);
        if ($bill['payment_status'] !== 'paid') {
            throw new ApiError('Only a paid entry can be reverted to pending.', 409);
        }
        $gross = (float)$bill['gross_amount'];
        $payable = round($gross > 0 ? $gross - (float)$bill['discount_amount'] : (float)$bill['amount'], 2);
        if ($payable < 0) {
            throw new ApiError('This bill has invalid payment totals and cannot be reverted.', 409);
        }
        $db->prepare(
            "UPDATE revenue_entries
             SET amount = ?, amount_paid = 0, balance_amount = ?, doctor_share = 0,
                 payment_status = 'pending', payment_mode = NULL, paid_at = NULL,
                 payment_remarks = ?
             WHERE id = ?"
        )->execute([
            number_format($payable, 2, '.', ''),
            number_format($payable, 2, '.', ''),
            'Payment reverted: ' . $remarks,
            $invoiceId,
        ]);
        if ($bill['patient_id'] !== null) {
            $db->prepare(
                "INSERT INTO security_audit_events (actor_id, action, patient_id)
                 VALUES (?, 'payment_reverted', ?)"
            )->execute([$user['user_id'], $bill['patient_id']]);
        }
        $db->commit();
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $error;
    }
    pc_json(['ok' => true]);
}

function pc_bulk_settle_payments(PDO $db, array $user, array $body): never
{
    pc_staff($user);
    $ids = $body['revenue_ids'] ?? null;
    if (!is_array($ids) || count($ids) < 1 || count($ids) > 100) {
        throw new ApiError('Select between 1 and 100 pending cases to update.');
    }
    $ids = array_values(array_unique(array_filter(
        array_map(static fn(mixed $id): string => is_scalar($id) ? trim((string)$id) : '', $ids),
        static fn(string $id): bool => $id !== ''
    )));
    if (count($ids) < 1) {
        throw new ApiError('Select at least one pending case.');
    }
    $mode = trim((string)($body['payment_mode'] ?? ''));
    if (!in_array($mode, ['cash', 'online'], true)) {
        throw new ApiError('Choose cash or online as the payment mode.');
    }
    $remarks = pc_required($body, 'remarks', 500);
    if (mb_strlen($remarks) < 3) {
        throw new ApiError('Enter a remark for this bulk payment update.');
    }
    try {
        $paidAt = (new DateTimeImmutable(pc_required($body, 'payment_date', 40)))
            ->setTimezone(new DateTimeZone('UTC'))
            ->format('Y-m-d H:i:s');
    } catch (Throwable) {
        throw new ApiError('Enter a valid payment date.');
    }
    $db->beginTransaction();
    try {
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $query = $db->prepare(
            "SELECT id, patient_id, amount, doctor_percentage, payment_status
             FROM revenue_entries WHERE id IN ({$placeholders}) FOR UPDATE"
        );
        $query->execute($ids);
        $bills = $query->fetchAll();
        if (count($bills) !== count($ids)) {
            throw new ApiError('One or more selected payment entries could not be found.', 404);
        }
        foreach ($bills as $bill) {
            if ($bill['payment_status'] !== 'pending') {
                throw new ApiError('One or more selected cases are no longer pending. Refresh and try again.', 409);
            }
            $amount = round((float)$bill['amount'], 2);
            $doctorShare = round($amount * (float)$bill['doctor_percentage'] / 100, 2);
            $db->prepare(
                "UPDATE revenue_entries
                 SET amount_paid = ?, balance_amount = 0, doctor_share = ?,
                     payment_status = 'paid', payment_mode = ?, paid_at = ?, payment_remarks = ?
                 WHERE id = ?"
            )->execute([
                number_format($amount, 2, '.', ''),
                number_format($doctorShare, 2, '.', ''),
                $mode,
                $paidAt,
                $remarks,
                $bill['id'],
            ]);
            if ($bill['patient_id'] !== null) {
                $db->prepare(
                    "INSERT INTO security_audit_events (actor_id, action, patient_id)
                     VALUES (?, 'payment_settled', ?)"
                )->execute([$user['user_id'], $bill['patient_id']]);
            }
        }
        $db->commit();
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $error;
    }
    pc_json(['updated' => count($bills)]);
}

function pc_create_contact_message(PDO $db, array $body): never
{
    $name = pc_required($body, 'full_name', 120);
    $email = trim((string)($body['email'] ?? ''));
    $message = pc_required($body, 'message', 5000);
    if (mb_strlen($name) < 2 || mb_strlen($message) < 5) {
        throw new ApiError('Enter your name and a message of at least 5 characters.');
    }
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new ApiError('Enter a valid email address.');
    }
    $db->prepare('INSERT INTO contact_messages (id, full_name, email, message) VALUES (?, ?, ?, ?)')
        ->execute([pc_uuid(), $name, $email !== '' ? $email : null, $message]);
    pc_json(['ok' => true], 201);
}

function pc_create_contact_message_reply(PDO $db, array $user, array $body): never
{
    pc_staff($user);
    $messageId = pc_required($body, 'contact_message_id', 36);
    $message = pc_required($body, 'message', 5000);
    $exists = $db->prepare('SELECT id FROM contact_messages WHERE id = ?');
    $exists->execute([$messageId]);
    if (!$exists->fetchColumn()) {
        throw new ApiError('This contact message could not be found.', 404);
    }
    $db->prepare(
        'INSERT INTO contact_message_replies (id, contact_message_id, author_id, message) VALUES (?, ?, ?, ?)'
    )->execute([pc_uuid(), $messageId, $user['user_id'], $message]);
    pc_json(['ok' => true], 201);
}

function pc_delete_seminar(PDO $db, array $user, string $seminarId): never
{
    pc_staff($user);
    $delete = $db->prepare('DELETE FROM seminars WHERE id = ?');
    $delete->execute([$seminarId]);
    if ($delete->rowCount() !== 1) {
        throw new ApiError('This SurgShorts seminar could not be found.', 404);
    }
    pc_json(['ok' => true]);
}

function pc_create_seminar(PDO $db, array $user, array $body): never
{
    pc_staff($user);
    $title = pc_required($body, 'title', 160);
    $slots = filter_var($body['slots'] ?? null, FILTER_VALIDATE_INT);
    if ($slots === false || $slots === null || $slots < 1 || $slots > 1000) {
        throw new ApiError('Enter a number of slots between 1 and 1000.');
    }

    try {
        $seminarAt = (new DateTimeImmutable(pc_required($body, 'seminar_at', 40)))
            ->setTimezone(new DateTimeZone('UTC'));
    } catch (Throwable) {
        throw new ApiError('Enter a valid seminar date and time.');
    }
    if ($seminarAt <= new DateTimeImmutable('+1 hour', new DateTimeZone('UTC'))) {
        throw new ApiError('The seminar must be scheduled more than one hour in the future.');
    }
    $id = pc_uuid();
    $db->prepare(
        'INSERT INTO seminars (id, title, seminar_at, slots, created_by) VALUES (?, ?, ?, ?, ?)'
    )->execute([$id, $title, $seminarAt->format('Y-m-d H:i:s'), $slots, $user['user_id']]);
    pc_json(['id' => $id], 201);
}

function pc_update_seminar(PDO $db, array $user, string $seminarId, array $body): never
{
    pc_staff($user);
    $title = pc_required($body, 'title', 160);
    $slots = filter_var($body['slots'] ?? null, FILTER_VALIDATE_INT);
    if ($slots === false || $slots === null || $slots < 1 || $slots > 1000) {
        throw new ApiError('Enter a number of slots between 1 and 1000.');
    }

    try {
        $seminarAt = (new DateTimeImmutable(pc_required($body, 'seminar_at', 40)))
            ->setTimezone(new DateTimeZone('UTC'));
    } catch (Throwable) {
        throw new ApiError('Enter a valid seminar date and time.');
    }

    $exists = $db->prepare('SELECT id FROM seminars WHERE id = ?');
    $exists->execute([$seminarId]);
    if (!$exists->fetchColumn()) {
        throw new ApiError('This SurgShorts seminar could not be found.', 404);
    }
    $registrationCount = $db->prepare('SELECT COUNT(*) FROM seminar_registrations WHERE seminar_id = ?');
    $registrationCount->execute([$seminarId]);
    if ($slots < (int)$registrationCount->fetchColumn()) {
        throw new ApiError('The slot count cannot be lower than the number of enrolled students.');
    }

    $db->prepare(
        'UPDATE seminars SET title = ?, seminar_at = ?, slots = ? WHERE id = ?'
    )->execute([$title, $seminarAt->format('Y-m-d H:i:s'), $slots, $seminarId]);
    pc_json(['ok' => true]);
}

function pc_normalize_seminar_mobile(string $value): string
{
    $mobile = preg_replace('/\D+/', '', $value);
    if (!is_string($mobile)) {
        throw new ApiError('Enter a valid mobile number.');
    }
    if (str_starts_with($mobile, '0091') && strlen($mobile) === 14) {
        $mobile = substr($mobile, 4);
    } elseif (str_starts_with($mobile, '91') && strlen($mobile) === 12) {
        $mobile = substr($mobile, 2);
    } elseif (str_starts_with($mobile, '0') && strlen($mobile) === 11) {
        $mobile = substr($mobile, 1);
    }
    if (strlen($mobile) < 10 || strlen($mobile) > 15) {
        throw new ApiError('Enter a valid mobile number.');
    }
    return $mobile;
}

function pc_seminar_mobile_aliases(string $mobile): array
{
    if (strlen($mobile) !== 10) {
        return [$mobile];
    }
    return [$mobile, '0' . $mobile, '91' . $mobile, '0091' . $mobile];
}

function pc_seminar_mobile_exists(PDO $db, string $seminarId, string $mobile, ?string $excludeId = null): bool
{
    $aliases = pc_seminar_mobile_aliases($mobile);
    $placeholders = implode(', ', array_fill(0, count($aliases), '?'));
    $sql = "SELECT id FROM seminar_registrations WHERE seminar_id = ? AND mobile IN ({$placeholders})";
    $params = [$seminarId, ...$aliases];
    if ($excludeId !== null) {
        $sql .= ' AND id <> ?';
        $params[] = $excludeId;
    }
    $query = $db->prepare($sql);
    $query->execute($params);
    return (bool)$query->fetchColumn();
}

function pc_register_seminar(PDO $db, array $body): never
{
    $seminarId = pc_required($body, 'seminar_id', 36);
    $name = pc_required($body, 'full_name', 120);
    $semester = pc_required($body, 'semester', 40);
    $mobile = pc_normalize_seminar_mobile((string)($body['mobile'] ?? ''));

    $db->beginTransaction();
    try {
        $seminarQuery = $db->prepare(
            'SELECT s.id, s.seminar_at, s.slots
             FROM seminars s WHERE s.id = ? FOR UPDATE'
        );
        $seminarQuery->execute([$seminarId]);
        $seminar = $seminarQuery->fetch();
        if ($seminar) {
            $countQuery = $db->prepare(
                'SELECT COUNT(*) FROM seminar_registrations WHERE seminar_id = ?'
            );
            $countQuery->execute([$seminarId]);
            $seminar['registration_count'] = (int)$countQuery->fetchColumn();
        }
        if (!$seminar || !pc_seminar_is_open($seminar)) {
            throw new ApiError('Registration for this seminar is closed or full.', 409);
        }
        if (pc_seminar_mobile_exists($db, $seminarId, $mobile)) {
            throw new ApiError('This mobile number is already registered for the seminar.', 409);
        }
        $db->prepare(
            'INSERT INTO seminar_registrations (id, seminar_id, full_name, semester, mobile)
             VALUES (?, ?, ?, ?, ?)'
        )->execute([pc_uuid(), $seminarId, $name, $semester, $mobile]);
        $db->commit();
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $error;
    }
    pc_json(['ok' => true], 201);
}

function pc_check_seminar_enrollment(PDO $db, array $body): never
{
    $seminarId = pc_required($body, 'seminar_id', 36);
    $mobile = pc_normalize_seminar_mobile((string)($body['mobile'] ?? ''));
    pc_json(['enrolled' => pc_seminar_mobile_exists($db, $seminarId, $mobile)]);
}

function pc_manage_seminar_registration(PDO $db, array $user, string $registrationId, string $method, array $body): never
{
    pc_staff($user);
    if ($method === 'DELETE') {
        $delete = $db->prepare('DELETE FROM seminar_registrations WHERE id = ?');
        $delete->execute([$registrationId]);
        if ($delete->rowCount() !== 1) {
            throw new ApiError('This seminar registration could not be found.', 404);
        }
        pc_json(['ok' => true]);
    }
    $name = pc_required($body, 'full_name', 120);
    $semester = pc_required($body, 'semester', 40);
    $mobile = pc_normalize_seminar_mobile((string)($body['mobile'] ?? ''));
    if (mb_strlen($name) < 2) {
        throw new ApiError('Enter a full name and valid mobile number for the registration.');
    }
    $registration = $db->prepare('SELECT seminar_id FROM seminar_registrations WHERE id = ?');
    $registration->execute([$registrationId]);
    $seminarId = $registration->fetchColumn();
    if (!$seminarId) {
        throw new ApiError('This seminar registration could not be found.', 404);
    }
    if (pc_seminar_mobile_exists($db, (string)$seminarId, $mobile, $registrationId)) {
        throw new ApiError('This mobile number is already registered for the seminar.', 409);
    }
    $update = $db->prepare(
        'UPDATE seminar_registrations SET full_name = ?, semester = ?, mobile = ? WHERE id = ?'
    );
    try {
        $update->execute([$name, $semester, $mobile, $registrationId]);
    } catch (PDOException $error) {
        if ($error->getCode() === '23000') {
            throw new ApiError('This mobile number is already registered for the seminar.', 409);
        }
        throw $error;
    }
    if ($update->rowCount() !== 1) {
        $exists = $db->prepare('SELECT id FROM seminar_registrations WHERE id = ?');
        $exists->execute([$registrationId]);
        if (!$exists->fetchColumn()) {
            throw new ApiError('This seminar registration could not be found.', 404);
        }
    }
    pc_json(['ok' => true]);
}

function pc_sign_url(string $attachmentId, int $expires, array $config): string
{
    $signature = hash_hmac('sha256', $attachmentId . ':' . $expires, $config['app_key']);
    return $config['api_base_url'] . '?action=attachment&id=' . rawurlencode($attachmentId)
        . '&expires=' . $expires . '&signature=' . $signature;
}

function pc_upload_attachment(PDO $db, array $user, string $recordId, array $config, ?array $tenant = null): never
{
    if ($tenant === null) {
        pc_staff($user);
        $record = $db->prepare('SELECT id, patient_id FROM patient_records WHERE id = ?');
        $record->execute([$recordId]);
    } else {
        $record = $db->prepare('SELECT id, patient_id FROM patient_records WHERE id = ? AND tenant_id = ?');
        $record->execute([$recordId, $tenant['id']]);
    }
    $recordRow = $record->fetch();
    if (!$recordRow) {
        throw new ApiError('The patient visit could not be found.', 404);
    }
    $upload = $_FILES['file'] ?? null;
    if (!$upload || $upload['error'] !== UPLOAD_ERR_OK || $upload['size'] > 10 * 1024 * 1024) {
        throw new ApiError('Choose an image or report smaller than 10 MB.');
    }
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($upload['tmp_name']);
    $extensions = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'application/pdf' => 'pdf'];
    if (!isset($extensions[$mime])) {
        throw new ApiError('Only JPEG, PNG, or PDF attachments are accepted.');
    }
    $directory = (string)$config['upload_directory'];
    if (!is_dir($directory) && !mkdir($directory, 0700, true) && !is_dir($directory)) {
        throw new ApiError('Private attachment storage is not available.', 500);
    }
    if (!is_writable($directory)) {
        throw new ApiError('Private attachment storage is not writable.', 500);
    }
    $documentRoot = realpath((string)($_SERVER['DOCUMENT_ROOT'] ?? ''));
    $resolvedDirectory = realpath($directory);
    if ($documentRoot && $resolvedDirectory
        && str_starts_with($resolvedDirectory . DIRECTORY_SEPARATOR, rtrim($documentRoot, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR)) {
        $protectionFile = $directory . DIRECTORY_SEPARATOR . '.htaccess';
        if (!is_file($protectionFile)
            && file_put_contents(
                $protectionFile,
                "Options -Indexes\n<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Order allow,deny\n  Deny from all\n</IfModule>\n",
                LOCK_EX,
            ) === false) {
            throw new ApiError('Private attachment storage must be protected from direct web access.', 500);
        }
    }
    $attachmentId = pc_uuid();
    $objectPath = $attachmentId . '.' . $extensions[$mime];
    $destination = $directory . DIRECTORY_SEPARATOR . $objectPath;
    if (!move_uploaded_file($upload['tmp_name'], $destination)) {
        throw new ApiError('The attachment could not be stored.', 500);
    }
    $name = basename((string)($upload['name'] ?? 'clinical-report'));
    $name = mb_substr(preg_replace('/[^a-zA-Z0-9._ -]/', '_', $name) ?: 'clinical-report', 0, 255);
    try {
        if ($tenant === null) {
            $db->prepare(
                'INSERT INTO record_attachments (id, record_id, patient_id, created_by, object_path, file_name, mime_type)
                 VALUES (?, ?, ?, ?, ?, ?, ?)'
            )->execute([$attachmentId, $recordId, $recordRow['patient_id'], $user['user_id'], $objectPath, $name, $mime]);
        } else {
            $db->prepare(
                'INSERT INTO record_attachments
                 (tenant_id, id, record_id, patient_id, created_by, object_path, file_name, mime_type)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([
                $tenant['id'], $attachmentId, $recordId, $recordRow['patient_id'],
                $user['user_id'], $objectPath, $name, $mime,
            ]);
        }
    } catch (Throwable $error) {
        if (is_file($destination) && !unlink($destination)) {
            error_log('Clinic orphan attachment cleanup failed: ' . $objectPath);
        }
        throw $error;
    }
    pc_json(['id' => $attachmentId, 'file_name' => $name]);
}

function pc_download_attachment(PDO $db, array $config): never
{
    $id = (string)($_GET['id'] ?? '');
    $expires = filter_var($_GET['expires'] ?? null, FILTER_VALIDATE_INT);
    $signature = (string)($_GET['signature'] ?? '');
    if (!preg_match('/^[a-f0-9-]{36}$/i', $id) || !$expires || $expires < time() || $expires > time() + 300) {
        throw new ApiError('This private attachment link has expired.', 403);
    }
    $expected = hash_hmac('sha256', $id . ':' . $expires, $config['app_key']);
    if (!hash_equals($expected, $signature)) {
        throw new ApiError('This private attachment link is invalid.', 403);
    }
    $query = $db->prepare('SELECT object_path, file_name, mime_type FROM record_attachments WHERE id = ?');
    $query->execute([$id]);
    $file = $query->fetch();
    if (!$file || basename($file['object_path']) !== $file['object_path']) {
        throw new ApiError('The private attachment could not be found.', 404);
    }
    $path = rtrim((string)$config['upload_directory'], DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . $file['object_path'];
    if (!is_file($path)) {
        throw new ApiError('The private attachment file is missing.', 404);
    }
    header_remove('Content-Type');
    header('Content-Type: ' . $file['mime_type']);
    header('Content-Disposition: inline; filename="' . str_replace('"', '', $file['file_name']) . '"');
    header('Cache-Control: private, no-store');
    header('X-Content-Type-Options: nosniff');
    readfile($path);
    exit;
}

function pc_handle_reminders(PDO $db, array $config): never
{
    $secret = (string)($config['reminder_cron_secret'] ?? '');
    $given = (string)($_SERVER['HTTP_X_REMINDER_SECRET'] ?? '');
    if ($secret === '' || !hash_equals($secret, $given)) {
        throw new ApiError('Unauthorised reminder job.', 401);
    }
    $emailConfig = $config['email'] ?? [];
    if (empty($emailConfig['resend_api_key']) || empty($emailConfig['from_address'])) {
        throw new ApiError('Appointment email reminders are not configured.', 503);
    }
    if (!preg_match('/^no-reply@/i', (string)$emailConfig['from_address'])) {
        throw new ApiError('The reminder sender must be a verified no-reply address.', 503);
    }
    $db->beginTransaction();
    $db->exec(
        "UPDATE appointment_email_reminders
         SET status = IF(attempt_count >= 5, 'failed', 'pending'), processing_started_at = NULL
         WHERE status = 'processing' AND processing_started_at < UTC_TIMESTAMP() - INTERVAL 30 MINUTE"
    );
    $query = $db->query(
        "SELECT r.id AS reminder_id, a.id AS appointment_id, p.email, c.name AS clinic_name,
                c.address, c.phone, c.map_url, a.appointment_at
         FROM appointment_email_reminders r
         JOIN appointments a ON a.id = r.appointment_id
         JOIN patients p ON p.id = a.patient_id
         JOIN clinics c ON c.id = a.clinic_id
         WHERE r.status = 'pending' AND r.scheduled_for <= UTC_TIMESTAMP()
           AND r.attempt_count < 5 AND a.status = 'confirmed'
         ORDER BY r.scheduled_for LIMIT 50 FOR UPDATE"
    );
    $reminders = $query->fetchAll();
    $ids = array_column($reminders, 'reminder_id');
    if ($ids) {
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $db->prepare(
            "UPDATE appointment_email_reminders
             SET status = 'processing', processing_started_at = UTC_TIMESTAMP(), attempt_count = attempt_count + 1
             WHERE id IN ({$placeholders})"
        )->execute($ids);
    }
    $db->commit();
    $sent = 0;
    $failed = 0;
    foreach ($reminders as $reminder) {
        $clinic = htmlspecialchars($reminder['clinic_name'], ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $clinicName = preg_replace('/[\r\n<>]/', '', (string)$reminder['clinic_name']) ?: 'Clinic';
        $escapedClinicName = htmlspecialchars($clinicName, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $address = htmlspecialchars($reminder['address'], ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $phone = htmlspecialchars($reminder['phone'], ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $mapUrl = htmlspecialchars($reminder['map_url'], ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $when = (new DateTimeImmutable($reminder['appointment_at'], new DateTimeZone('UTC')))
            ->setTimezone(new DateTimeZone('Asia/Kolkata'))->format('l, d M Y \a\t g:i A');
        $escapedWhen = htmlspecialchars($when, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $curl = curl_init('https://api.resend.com/emails');
        curl_setopt_array($curl, [
            CURLOPT_POST => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 20,
            CURLOPT_HTTPHEADER => [
                'Authorization: Bearer ' . $emailConfig['resend_api_key'],
                'Content-Type: application/json',
            ],
            CURLOPT_POSTFIELDS => json_encode([
                'from' => $clinicName . ' <' . $emailConfig['from_address'] . '>',
                'to' => [$reminder['email']],
                'subject' => 'Your upcoming appointment · ' . $clinicName,
                'text' => "A reminder for your appointment at {$clinicName} on {$when} at {$clinic}, {$address}. For changes, contact the clinic at {$phone}. This is an automated no-reply email.",
                'html' => "<div style=\"font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#183b3a\"><h1>A little reminder for your visit.</h1><p>Your appointment at {$escapedClinicName} is on <strong>{$escapedWhen}</strong>.</p><p><strong>{$clinic}</strong><br>{$address}</p><p><a href=\"tel:{$phone}\">Contact the clinic</a> · <a href=\"{$mapUrl}\">View location</a></p><p>This is an automated no-reply reminder. No clinical information is included.</p></div>",
            ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
        ]);
        $response = curl_exec($curl);
        $status = (int)curl_getinfo($curl, CURLINFO_HTTP_CODE);
        $transportError = curl_error($curl);
        curl_close($curl);
        $deliveryError = $response !== false && $status >= 200 && $status < 300
            ? null
            : ($transportError !== '' ? $transportError : 'Email provider returned HTTP ' . $status . '.');
        if ($deliveryError === null) {
            $db->prepare(
                "UPDATE appointment_email_reminders SET status='sent', sent_at=UTC_TIMESTAMP(), processing_started_at=NULL
                 WHERE id=? AND status='processing'"
            )->execute([$reminder['reminder_id']]);
            $db->prepare('UPDATE appointments SET email_sent_at=UTC_TIMESTAMP() WHERE id=?')->execute([$reminder['appointment_id']]);
            $sent++;
        } else {
            $db->prepare(
                "UPDATE appointment_email_reminders SET status=IF(attempt_count >= 5, 'failed', 'pending'),
                 processing_started_at=NULL, last_error=? WHERE id=? AND status='processing'"
            )->execute([mb_substr($deliveryError, 0, 1000), $reminder['reminder_id']]);
            error_log('Clinic reminder delivery failed: ' . $deliveryError);
            $failed++;
        }
    }
    pc_json(['sent' => $sent, 'failed' => $failed]);
}

function pc_route(PDO $db, array $config): never
{
    $action = (string)($_GET['action'] ?? '');
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    pc_mt_route($db, $config, $action, $method);
    $enabledActions = ['health', 'register', 'login', 'me', 'logout', 'tenant-context', 'change-password'];
    if (!in_array($action, $enabledActions, true) && !pc_legacy_action_enabled($action, $config)) {
        throw new ApiError(
            'This legacy API action is disabled until it has tenant-scoped data access, permission checks, and audit coverage.',
            503,
        );
    }
    if ($action === 'medipoly-callback') {
        if ($method !== 'POST') {
            throw new ApiError('The Medipoly callback requires POST.', 405);
        }
        pc_medipoly_callback($db, $config);
    }
    if ($action === 'health' && $method === 'GET') {
        pc_json(['ok' => true]);
    }
    if ($action === 'appointment-slots' && $method === 'GET') {
        pc_appointment_slots(
            $db,
            trim((string)($_GET['clinic'] ?? '')),
            trim((string)($_GET['date'] ?? ''))
        );
    }
    if (in_array($action, ['register', 'login', 'me', 'logout', 'change-password'], true)) {
        pc_auth($db, $config, $action, $method);
    }
    if ($action === 'attachment' && $method === 'GET') {
        pc_download_attachment($db, $config);
    }
    if ($action === 'run-reminders' && $method === 'POST') {
        pc_handle_reminders($db, $config);
    }
    if ($action === 'seminars' && $method === 'GET') {
        $query = $db->query(
            'SELECT s.id, s.title, s.seminar_at, s.slots,
                    (SELECT COUNT(*) FROM seminar_registrations r WHERE r.seminar_id = s.id) AS registration_count
             FROM seminars s
             WHERE s.seminar_at > DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR)
               AND (SELECT COUNT(*) FROM seminar_registrations r WHERE r.seminar_id = s.id) < s.slots
             ORDER BY s.seminar_at ASC LIMIT 1'
        );
        $seminar = $query->fetch();
        if ($seminar) {
            $seminar['seminar_at'] = pc_iso($seminar['seminar_at']);
        }
        $seminarList = $db->query(
            'SELECT id, title, seminar_at FROM seminars ORDER BY seminar_at DESC LIMIT 50'
        )->fetchAll();
        foreach ($seminarList as &$seminarOption) {
            $seminarOption['seminar_at'] = pc_iso($seminarOption['seminar_at']);
        }
        unset($seminarOption);
        pc_json(['seminar' => $seminar ?: null, 'seminars' => $seminarList]);
    }
    if ($action === 'seminar-register' && $method === 'POST') {
        pc_register_seminar($db, pc_body());
    }
    if ($action === 'seminar-enrollment' && $method === 'POST') {
        pc_check_seminar_enrollment($db, pc_body());
    }
    if ($action === 'contact-messages' && $method === 'POST') {
        pc_create_contact_message($db, pc_body());
    }
    if ($action === 'clinic-schedules' && $method === 'GET') {
        $rows = $db->query(
            "SELECT c.slug, c.name, s.day_of_week, s.opens_at, s.closes_at, s.is_active
             FROM clinics c
             LEFT JOIN clinic_schedules s ON s.clinic_id = c.id
             WHERE c.is_active = 1
             ORDER BY c.name, s.day_of_week"
        )->fetchAll();
        $schedules = [];
        foreach ($rows as $row) {
            $slug = $row['slug'];
            if (!isset($schedules[$slug])) {
                $schedules[$slug] = ['slug' => $slug, 'name' => $row['name'], 'schedules' => []];
            }
            if ($row['day_of_week'] !== null) {
                $schedules[$slug]['schedules'][] = [
                    'day_of_week' => (int)$row['day_of_week'],
                    'opens_at' => substr((string)$row['opens_at'], 0, 5),
                    'closes_at' => substr((string)$row['closes_at'], 0, 5),
                    'is_active' => (bool)$row['is_active'],
                ];
            }
        }
        pc_json(['clinics' => array_values($schedules)]);
    }
    if (in_array($action, ['partner-appointments', 'partner-appointment-status'], true)) {
        pc_partner_auth($config);
    }
    if ($action === 'partner-appointments') {
        if ($method !== 'POST') {
            throw new ApiError('Partner appointment booking requires POST.', 405);
        }
        $booking = pc_book_appointment($db, null, $config, pc_body());
        pc_json(['appointment' => pc_partner_appointment($db, $booking['id'])], 201);
    }
    if ($action === 'partner-appointment-status') {
        if ($method !== 'GET') {
            throw new ApiError('Partner appointment status requires GET.', 405);
        }
        $appointmentId = trim((string)($_GET['id'] ?? ''));
        if (!preg_match('/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i', $appointmentId)) {
            throw new ApiError('Enter a valid appointment ID.');
        }
        pc_json(['appointment' => pc_partner_appointment($db, $appointmentId)]);
    }
    if ($action === 'appointments' && $method === 'POST') {
        pc_json(pc_book_appointment($db, null, $config, pc_body()));
    }
    $user = pc_user($db);
    $id = trim((string)($_GET['id'] ?? ''));

    if ($action === 'appointments' && $method === 'GET') {
        if ($user['role'] !== 'patient') {
            pc_staff($user);
        }
        pc_json(['appointments' => pc_appointment_rows($db, $user, $_GET)]);
    }
    if ($action === 'contact-messages' && $method === 'GET') {
        pc_staff($user);
        $rows = $db->query('SELECT id, full_name, email, message, created_at FROM contact_messages ORDER BY created_at DESC LIMIT 100')->fetchAll();
        $replies = $db->query(
            'SELECT r.id, r.contact_message_id, r.message, r.created_at, COALESCE(p.full_name, "Clinical staff") AS author_name
             FROM contact_message_replies r
             JOIN profiles p ON p.user_id = r.author_id
             ORDER BY r.created_at ASC'
        )->fetchAll();
        $repliesByMessage = [];
        foreach (pc_iso_rows($replies, ['created_at']) as $reply) {
            $repliesByMessage[$reply['contact_message_id']][] = $reply;
        }
        foreach ($rows as &$row) {
            $row['replies'] = $repliesByMessage[$row['id']] ?? [];
        }
        unset($row);
        pc_json(['messages' => pc_iso_rows($rows, ['created_at'])]);
    }
    if ($action === 'contact-message-replies' && $method === 'POST') {
        pc_create_contact_message_reply($db, $user, pc_body());
    }
    if ($action === 'appointment-waitlist' && $method === 'GET') {
        if ($user['role'] !== 'patient') {
            pc_staff($user);
        }
        $waitlistQuery = $db->prepare(
            "SELECT w.id, w.appointment_at, w.service_type, w.status, p.full_name, c.name AS clinic_name
             FROM appointment_waitlist w
             JOIN patients p ON p.id = w.patient_id
             JOIN clinics c ON c.id = w.clinic_id
             WHERE w.created_by = ? AND w.status = 'queued'
             ORDER BY w.appointment_at ASC, w.created_at ASC"
        );
        $waitlistQuery->execute([$user['user_id']]);
        $waitlistRows = pc_iso_rows($waitlistQuery->fetchAll(), ['appointment_at']);
        pc_json(['items' => $waitlistRows]);
    }
    if ($action === 'appointment-waitlist' && $method === 'PATCH') {
        if ($user['role'] !== 'patient') {
            pc_staff($user);
        }
        $update = $db->prepare(
            "UPDATE appointment_waitlist SET status = 'cancelled'
             WHERE id = ? AND created_by = ? AND status = 'queued'"
        );
        $update->execute([$id, $user['user_id']]);
        if ($update->rowCount() !== 1) {
            throw new ApiError('This waitlist entry could not be cancelled.', 409);
        }
        pc_json(['ok' => true]);
    }
    if ($action === 'appointment-waitlist' && $method === 'POST') {
        pc_join_appointment_waitlist($db, $user, pc_body());
    }
    if ($action === 'appointment-status' && $method === 'PATCH') {
        pc_staff($user);
        $status = (string)(pc_body()['status'] ?? '');
        if (!in_array($status, ['completed', 'cancelled'], true)) {
            throw new ApiError('Choose a valid appointment status.');
        }
        $db->beginTransaction();
        try {
            $appointmentQuery = $db->prepare(
                "SELECT clinic_id, appointment_at FROM appointments WHERE id = ? AND status = 'confirmed' FOR UPDATE"
            );
            $appointmentQuery->execute([$id]);
            $appointment = $appointmentQuery->fetch();
            if (!$appointment) {
                throw new ApiError('The appointment could not be updated. It may have already changed.', 409);
            }
            $db->prepare('UPDATE appointments SET status = ? WHERE id = ?')->execute([$status, $id]);
            if ($status === 'cancelled') {
                $db->prepare(
                    "UPDATE appointment_email_reminders SET status = 'cancelled'
                     WHERE appointment_id = ? AND status IN ('pending', 'failed')"
                )->execute([$id]);
                pc_promote_appointment_waitlist($db, $appointment['clinic_id'], $appointment['appointment_at']);
            }
            $db->commit();
        } catch (Throwable $error) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $error;
        }
        pc_json(['ok' => true]);
    }
    if ($action === 'appointment-manage' && in_array($method, ['PATCH', 'DELETE'], true)) {
        pc_manage_appointment($db, $user, $id, $method, $method === 'PATCH' ? pc_body() : []);
    }
    if ($action === 'appointment-blocks' && in_array($method, ['GET', 'POST', 'DELETE'], true)) {
        pc_appointment_blocks($db, $user, $method, $id, $method === 'POST' ? pc_body() : []);
    }
    if ($action === 'dashboard' && $method === 'GET') {
        pc_staff($user);
        $goa = new DateTimeZone('Asia/Kolkata');
        $utcDayStart = (new DateTimeImmutable('now', $goa))->setTime(0, 0)->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        $utcDayEnd = (new DateTimeImmutable('now', $goa))->setTime(0, 0)->modify('+1 day')->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        $utcMonthStart = (new DateTimeImmutable('now', $goa))->modify('first day of this month')->setTime(0, 0)
            ->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        $patientCount = (int)$db->query('SELECT COUNT(*) FROM patients')->fetchColumn();
        $caseCount = (int)$db->query('SELECT COUNT(*) FROM patient_records')->fetchColumn();
        $pendingCaseCount = (int)$db->query("SELECT COUNT(*) FROM revenue_entries WHERE payment_status = 'pending'")->fetchColumn();
        $seminarCount = (int)$db->query(
            'SELECT COUNT(*) FROM seminars WHERE seminar_at > UTC_TIMESTAMP()'
        )->fetchColumn();
        $seminarRegistrationCount = (int)$db->query('SELECT COUNT(*) FROM seminar_registrations')->fetchColumn();
        $todayQuery = $db->prepare(
            "SELECT COUNT(*) FROM appointments
             WHERE appointment_at >= ? AND appointment_at < ?
               AND status <> 'cancelled'"
        );
        $todayQuery->execute([$utcDayStart, $utcDayEnd]);
        $todayCount = (int)$todayQuery->fetchColumn();
        $revenueQuery = $db->prepare(
            "SELECT COALESCE(SUM(amount), 0) FROM revenue_entries
             WHERE payment_status = 'paid'
               AND paid_at >= ?"
        );
        $revenueQuery->execute([$utcMonthStart]);
        $monthRevenue = (float)$revenueQuery->fetchColumn();
        $otherIncomeQuery = $db->prepare(
            'SELECT COALESCE(SUM(amount), 0) FROM other_income_entries WHERE received_at >= ?'
        );
        $otherIncomeQuery->execute([$utcMonthStart]);
        $monthRevenue += (float)$otherIncomeQuery->fetchColumn();
        $upcoming = pc_appointment_rows($db, $user, ['upcoming' => '1', 'ascending' => '1', 'include_cancelled' => '0']);
        pc_json([
            'patient_count' => $patientCount,
            'case_count' => $caseCount,
            'pending_case_count' => $pendingCaseCount,
            'seminar_count' => $seminarCount,
            'seminar_registration_count' => $seminarRegistrationCount,
            'today_count' => $todayCount,
            'month_revenue' => $monthRevenue,
            'upcoming' => array_slice($upcoming, 0, 5),
        ]);
    }
    if ($action === 'patients' && $method === 'POST') {
        pc_create_patient($db, $user, pc_body());
    }
    if ($action === 'patients' && $method === 'GET') {
        pc_staff($user);
        $code = strtoupper(trim((string)($_GET['code'] ?? '')));
        $patientId = trim((string)($_GET['id'] ?? ''));
        $search = trim((string)($_GET['q'] ?? ''));
        $clinicSlug = trim((string)($_GET['clinic'] ?? ''));
        $sql = 'SELECT patients.id, patients.patient_code, patients.full_name, patients.phone,
                   patients.email, patients.date_of_birth, patients.age_years, patients.relationship, patients.height_cm,
                   patients.weight_kg, patients.created_at, clinic.name AS clinic_name,
                   clinic.slug AS clinic_slug
            FROM patients LEFT JOIN clinics clinic ON clinic.id = patients.clinic_id';
        $params = [];
        if ($code !== '') {
            $sql .= ' WHERE patients.patient_code = ?';
            $params[] = $code;
        } elseif ($patientId !== '') {
            $sql .= ' WHERE patients.id = ?';
            $params[] = $patientId;
        } elseif ($search !== '' && preg_match('/^[A-Z]{2,}-\d{2,4}-\d{6}$/i', $search)) {
            $sql .= ' WHERE UPPER(patients.patient_code) = ?';
            $params[] = strtoupper($search);
        } elseif ($search !== '' && preg_match('/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i', $search)) {
            $sql .= ' WHERE patients.id = ?';
            $params[] = strtolower($search);
        } elseif ($search !== '') {
            $like = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $search) . '%';
            $digits = preg_replace('/\D+/', '', $search) ?? '';
            $phoneLike = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $digits !== '' ? $digits : $search) . '%';
            $sql .= ' WHERE (patients.patient_code LIKE ? OR patients.full_name LIKE ? OR patients.phone LIKE ?
                      OR REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(patients.phone, \'\'), \' \', \'\'), \'-\', \'\'), \'+\', \'\'), \'(\', \'\'), \')\', \'\'), \'.\', \'\') LIKE ?
                      OR patients.id LIKE ?)';
            array_push($params, $like, $like, $like, $phoneLike, $like);
        }
        if ($clinicSlug !== '') {
            $prefix = str_contains($sql, ' WHERE ') ? ' AND ' : ' WHERE ';
            $sql .= $prefix . '(clinic.slug = ? OR EXISTS (
                SELECT 1 FROM patient_records pr JOIN clinics c ON c.id = pr.clinic_id
                WHERE pr.patient_id = patients.id AND c.slug = ?
            ))';
            $params[] = $clinicSlug;
            $params[] = $clinicSlug;
        }
        $sql .= ' ORDER BY patients.created_at DESC LIMIT 100';
        $query = $db->prepare($sql);
        $query->execute($params);
        $rows = pc_iso_rows($query->fetchAll(), ['created_at']);
        if ($code !== '' || $patientId !== '') {
            if (!$rows) {
                throw new ApiError('No patient found with that ID. You can create a new patient below.', 404);
            }
            pc_json(['patient' => $rows[0]]);
        }
        pc_json(['patients' => $rows]);
    }
    if ($action === 'patient-history' && $method === 'GET') {
        pc_staff($user);
        $patientQuery = $db->prepare(
            'SELECT p.id, p.patient_code, p.full_name, p.phone, p.email, p.date_of_birth, p.age_years,
                    p.relationship, p.height_cm, p.weight_kg, p.created_at, c.name AS clinic_name,
                    c.slug AS clinic_slug
             FROM patients p LEFT JOIN clinics c ON c.id = p.clinic_id WHERE p.id = ?'
        );
        $patientQuery->execute([$id]);
        $patient = $patientQuery->fetch();
        if (!$patient) {
            throw new ApiError('Patient record not found.', 404);
        }
        $db->prepare(
            "INSERT INTO security_audit_events (actor_id, action, patient_id)
             VALUES (?, 'patient_history_viewed', ?)"
        )->execute([$user['user_id'], $id]);
        $patient['created_at'] = pc_iso($patient['created_at']);
        $clinicFilter = trim((string)($_GET['clinic'] ?? ''));
        $recordsSql =
            'SELECT r.id, r.visited_at, r.chief_complaint, r.height_cm, r.weight_kg, r.history, r.diagnosis,
                    r.treatment_plan, r.clinical_notes, c.name AS clinic_name, c.slug AS clinic_slug,
                    re.gross_amount, re.discount_amount, re.amount_paid, re.balance_amount, re.paid_at,
                    re.doctor_percentage, re.doctor_share, re.payment_status, re.payment_mode,
                    ct.category AS case_category, ct.name AS case_type
             FROM patient_records r JOIN clinics c ON c.id = r.clinic_id
             LEFT JOIN revenue_entries re ON re.record_id = r.id
             LEFT JOIN case_types ct ON ct.id = r.case_type_id
             WHERE r.patient_id = ?';
        $recordsParams = [$id];
        if ($clinicFilter !== '') {
            $recordsSql .= ' AND c.slug = ?';
            $recordsParams[] = $clinicFilter;
        }
        $recordsQuery = $db->prepare($recordsSql . ' ORDER BY r.visited_at DESC');
        $recordsQuery->execute($recordsParams);
        $records = pc_iso_rows($recordsQuery->fetchAll(), ['visited_at', 'paid_at']);
        $filesQuery = $db->prepare(
            'SELECT id, record_id, object_path, file_name, mime_type FROM record_attachments
             WHERE patient_id = ? ORDER BY created_at ASC'
        );
        $filesQuery->execute([$id]);
        $files = $filesQuery->fetchAll();
        foreach ($records as &$record) {
            $record['clinics'] = ['name' => $record['clinic_name'], 'slug' => $record['clinic_slug']];
            unset($record['clinic_name'], $record['clinic_slug']);
            $record['attachments'] = [];
            foreach ($files as $file) {
                if ($file['record_id'] === $record['id']) {
                    $file['url'] = pc_sign_url($file['id'], time() + 300, $config);
                    $record['attachments'][] = $file;
                }
            }
        }
        unset($record);
        pc_json(['patient' => $patient, 'records' => $records]);
    }
    if ($action === 'records' && $method === 'POST') {
        pc_create_record($db, $user, pc_body());
    }
    if ($action === 'case-types' && $method === 'GET') {
        pc_staff($user);
        $rows = $db->query(
            'SELECT id, category, name FROM case_types WHERE is_active = 1
             ORDER BY FIELD(category, \'consultation\', \'procedures\', \'surgeries\'), id'
        )->fetchAll();
        pc_json(['case_types' => $rows]);
    }
    if ($action === 'cases' && $method === 'GET') {
        pc_staff($user);
        $category = trim((string)($_GET['category'] ?? ''));
        if (!in_array($category, ['all', 'consultation', 'procedures', 'surgeries'], true)) {
            throw new ApiError('Choose a valid case category.');
        }
        $sql =
            'SELECT r.id, re.invoice_number, r.visited_at, r.chief_complaint, ct.category AS case_category,
                    ct.name AS case_type, p.id AS patient_id, p.patient_code, p.full_name, p.phone,
                    c.name AS clinic_name, re.id AS revenue_id, re.payment_status, re.amount,
                    re.amount_paid, re.balance_amount, re.payment_mode, re.paid_at, re.payment_remarks
             FROM patient_records r
             JOIN case_types ct ON ct.id = r.case_type_id
             JOIN patients p ON p.id = r.patient_id
             JOIN clinics c ON c.id = r.clinic_id
             LEFT JOIN revenue_entries re ON re.record_id = r.id
             WHERE r.visited_at >= ? AND r.visited_at < ?';
        $params = [];
        if ($category !== 'all') {
            $sql .= ' AND ct.category = ?';
            $params[] = $category;
        }
        $sql .= '
             ORDER BY r.visited_at DESC';
        $range = pc_date_range_utc($_GET);
        if ($range === null) {
            $goa = new DateTimeZone('Asia/Kolkata');
            $today = new DateTimeImmutable('today', $goa);
            $range = [
                $today->modify('-1 year')->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s'),
                $today->modify('+1 day')->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s'),
            ];
        }
        $query = $db->prepare($sql);
        $query->execute([...$range, ...$params]);
        $rows = pc_iso_rows($query->fetchAll(), ['visited_at']);
        $rows = pc_iso_rows($rows, ['paid_at']);
        pc_json(['cases' => $rows]);
    }
    if ($action === 'seminar-admin' && $method === 'GET') {
        pc_staff($user);
        $rows = $db->query(
            'SELECT s.id, s.title, s.seminar_at, s.slots, s.created_at,
                    (SELECT COUNT(*) FROM seminar_registrations r WHERE r.seminar_id = s.id) AS registration_count
             FROM seminars s ORDER BY s.seminar_at DESC LIMIT 50'
        )->fetchAll();
        foreach ($rows as &$seminar) {
            $seminar['seminar_at'] = pc_iso($seminar['seminar_at']);
            $seminar['created_at'] = pc_iso($seminar['created_at']);
            $registrations = $db->prepare(
                'SELECT id, full_name, semester, mobile, created_at FROM seminar_registrations
                 WHERE seminar_id = ? ORDER BY created_at ASC'
            );
            $registrations->execute([$seminar['id']]);
            $seminar['registrations'] = pc_iso_rows($registrations->fetchAll(), ['created_at']);
        }
        unset($seminar);
        pc_json(['seminars' => $rows]);
    }
    if ($action === 'seminar-admin' && $method === 'POST') {
        pc_create_seminar($db, $user, pc_body());
    }
    if ($action === 'seminar-admin' && $method === 'PATCH') {
        pc_update_seminar($db, $user, $id, pc_body());
    }
    if ($action === 'seminar-admin' && $method === 'DELETE') {
        pc_delete_seminar($db, $user, $id);
    }
    if ($action === 'seminar-registration' && in_array($method, ['PATCH', 'DELETE'], true)) {
        pc_manage_seminar_registration($db, $user, $id, $method, $method === 'PATCH' ? pc_body() : []);
    }
    if ($action === 'record-attachment' && $method === 'POST') {
        pc_upload_attachment($db, $user, $id, $config);
    }
    if ($action === 'invoice' && $method === 'GET') {
        pc_staff($user);
        $query = $db->prepare(
            'SELECT r.id, r.invoice_number, r.amount, r.gross_amount, r.discount_amount,
                    r.amount_paid, r.balance_amount, r.doctor_percentage, r.doctor_share,
                    r.description, r.payment_status, r.payment_mode, r.paid_at, r.payment_remarks,
                    r.created_at, pr.visited_at,
                    p.full_name AS patient_name, p.patient_code, p.phone AS patient_phone,
                    c.name AS clinic_name, c.address AS clinic_address, c.phone AS clinic_phone
             FROM revenue_entries r
             LEFT JOIN patient_records pr ON pr.id = r.record_id
             LEFT JOIN patients p ON p.id = r.patient_id
             JOIN clinics c ON c.id = r.clinic_id
             WHERE r.record_id = ? OR r.id = ?
             ORDER BY (r.record_id = ?) DESC
             LIMIT 1'
        );
        $query->execute([$id, $id, $id]);
        $invoice = $query->fetch();
        if (!$invoice) {
            throw new ApiError('No bill is available for this visit.', 404);
        }
        $invoice = pc_iso_rows([$invoice], ['created_at', 'visited_at', 'paid_at'])[0];
        $invoice['patients'] = [
            'full_name' => $invoice['patient_name'],
            'patient_code' => $invoice['patient_code'],
            'phone' => $invoice['patient_phone'],
        ];
        $invoice['clinics'] = [
            'name' => $invoice['clinic_name'],
            'address' => $invoice['clinic_address'],
            'phone' => $invoice['clinic_phone'],
        ];
        unset($invoice['patient_name'], $invoice['patient_code'], $invoice['patient_phone'],
            $invoice['clinic_name'], $invoice['clinic_address'], $invoice['clinic_phone']);
        pc_json(['invoice' => $invoice]);
    }
    if ($action === 'invoice-update' && $method === 'POST') {
        pc_update_invoice($db, $user, $id, pc_body());
    }
    if ($action === 'invoice-paid' && $method === 'POST') {
        pc_settle_payment($db, $user, $id, pc_body());
    }
    if ($action === 'payment-settle' && $method === 'POST') {
        pc_settle_payment($db, $user, $id, pc_body());
    }
    if ($action === 'payment-bulk-settle' && $method === 'POST') {
        pc_bulk_settle_payments($db, $user, pc_body());
    }
    if ($action === 'payment-revert' && $method === 'POST') {
        pc_revert_payment($db, $user, $id, pc_body());
    }
    if ($action === 'reports' && $method === 'GET') {
        pc_staff($user);
        $yearStart = (new DateTimeImmutable('first day of january this year', new DateTimeZone('Asia/Kolkata')))
            ->setTime(0, 0)->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        $range = pc_date_range_utc($_GET);
        if ($range === null) {
            $range = [
                (new DateTimeImmutable('first day of january this year', new DateTimeZone('Asia/Kolkata')))
                    ->setTime(0, 0)->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s'),
                (new DateTimeImmutable('first day of january next year', new DateTimeZone('Asia/Kolkata')))
                    ->setTime(0, 0)->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s'),
            ];
        }
        $query = $db->prepare(
            'SELECT r.id, r.invoice_number, r.amount, r.gross_amount, r.discount_amount,
                    r.amount_paid, r.balance_amount, r.doctor_percentage, r.doctor_share,
                    r.description, r.payment_status, r.payment_mode, r.paid_at, r.payment_remarks,
                    r.created_at, pr.visited_at,
                    p.full_name AS patient_name, p.patient_code, p.phone AS patient_phone,
                    c.id AS clinic_id, c.name AS clinic_name
             FROM revenue_entries r
             LEFT JOIN patient_records pr ON pr.id = r.record_id
             LEFT JOIN clinics c ON c.id = r.clinic_id
             LEFT JOIN patients p ON p.id = r.patient_id
             WHERE (r.paid_at >= ? AND r.paid_at < ?) OR r.payment_status = \'pending\'
             ORDER BY r.paid_at DESC LIMIT 2500'
        );
        $query->execute($range);
        $rows = pc_iso_rows($query->fetchAll(), ['created_at', 'visited_at', 'paid_at']);
        foreach ($rows as &$row) {
            $row['clinics'] = $row['clinic_id'] === null
                ? null
                : ['id' => $row['clinic_id'], 'name' => $row['clinic_name']];
            unset($row['clinic_id'], $row['clinic_name']);
        }
        unset($row);
        $expenseQuery = $db->prepare(
            'SELECT e.id, e.category, e.description, e.amount, e.spent_at,
                    c.id AS clinic_id, c.name AS clinic_name
             FROM expenses e LEFT JOIN clinics c ON c.id = e.clinic_id
             WHERE e.spent_at >= ? AND e.spent_at < ? ORDER BY e.spent_at DESC LIMIT 2500'
        );
        $expenseQuery->execute($range);
        $expenses = $expenseQuery->fetchAll();
        foreach ($expenses as &$expense) {
            $expense['spent_at'] = pc_iso($expense['spent_at']);
            $expense['clinics'] = $expense['clinic_id'] === null
                ? null
                : ['id' => $expense['clinic_id'], 'name' => $expense['clinic_name']];
            unset($expense['clinic_id'], $expense['clinic_name']);
        }
        unset($expense);
        $otherIncomeQuery = $db->prepare(
            'SELECT id, source, description, amount, received_at
             FROM other_income_entries
             WHERE received_at >= ? AND received_at < ?
             ORDER BY received_at DESC, created_at DESC'
        );
        $otherIncomeQuery->execute($range);
        $otherIncome = $otherIncomeQuery->fetchAll();
        foreach ($otherIncome as &$income) {
            $income['received_at'] = pc_iso($income['received_at']);
        }
        unset($income);
        pc_json(['entries' => $rows, 'expenses' => $expenses, 'other_income' => $otherIncome]);
    }
    if ($action === 'other-income' && $method === 'GET') {
        pc_staff($user);
        $query = $db->query(
            'SELECT id, source, description, amount, received_at
             FROM other_income_entries
             ORDER BY received_at DESC, created_at DESC'
        );
        $entries = $query->fetchAll();
        foreach ($entries as &$entry) {
            $entry['received_at'] = pc_iso($entry['received_at']);
        }
        unset($entry);
        pc_json(['entries' => $entries]);
    }
    if ($action === 'other-income' && $method === 'POST') {
        pc_staff($user);
        $body = pc_body();
        $source = pc_required($body, 'source', 80);
        $description = trim((string)($body['description'] ?? ''));
        if (mb_strlen($description) > 255) {
            throw new ApiError('Income details must be 255 characters or fewer.');
        }
        $amount = $body['amount'] ?? null;
        if (!is_numeric($amount) || (float)$amount <= 0) {
            throw new ApiError('Enter an income amount greater than zero.');
        }
        try {
            $receivedAt = (new DateTimeImmutable(pc_required($body, 'received_at')))
                ->setTimezone(new DateTimeZone('UTC'));
        } catch (Throwable) {
            throw new ApiError('Enter a valid income date.');
        }
        $id = pc_uuid();
        $db->prepare(
            'INSERT INTO other_income_entries (id, entered_by, source, description, amount, received_at)
             VALUES (?, ?, ?, ?, ?, ?)'
        )->execute([
            $id,
            $user['user_id'],
            $source,
            $description,
            number_format((float)$amount, 2, '.', ''),
            $receivedAt->format('Y-m-d H:i:s'),
        ]);
        pc_json(['id' => $id], 201);
    }
    if ($action === 'other-income' && in_array($method, ['PATCH', 'DELETE'], true)) {
        pc_staff($user);
        $existingQuery = $db->prepare('SELECT id FROM other_income_entries WHERE id = ?');
        $existingQuery->execute([$id]);
        if (!$existingQuery->fetchColumn()) {
            throw new ApiError('This other income entry could not be found.', 404);
        }
        if ($method === 'DELETE') {
            $db->prepare('DELETE FROM other_income_entries WHERE id = ?')->execute([$id]);
            pc_json(['id' => $id, 'deleted' => true]);
        }
        $body = pc_body();
        $source = pc_required($body, 'source', 80);
        $description = trim((string)($body['description'] ?? ''));
        if (mb_strlen($description) > 255) {
            throw new ApiError('Income details must be 255 characters or fewer.');
        }
        $amount = $body['amount'] ?? null;
        if (!is_numeric($amount) || (float)$amount <= 0) {
            throw new ApiError('Enter an income amount greater than zero.');
        }
        try {
            $receivedAt = (new DateTimeImmutable(pc_required($body, 'received_at')))
                ->setTimezone(new DateTimeZone('UTC'));
        } catch (Throwable) {
            throw new ApiError('Enter a valid income date.');
        }
        $db->prepare(
            'UPDATE other_income_entries
             SET source = ?, description = ?, amount = ?, received_at = ?
             WHERE id = ?'
        )->execute([
            $source,
            $description,
            number_format((float)$amount, 2, '.', ''),
            $receivedAt->format('Y-m-d H:i:s'),
            $id,
        ]);
        pc_json(['id' => $id, 'updated' => true]);
    }
    if ($action === 'expenses' && $method === 'GET') {
        pc_staff($user);
        $sql = 'SELECT e.id, e.category, e.description, e.amount, e.spent_at,
                       c.id AS clinic_id, c.name AS clinic_name, c.slug AS clinic_slug
                FROM expenses e LEFT JOIN clinics c ON c.id = e.clinic_id WHERE 1 = 1';
        $params = [];
        if (!empty($_GET['clinic'])) {
            $sql .= ' AND c.slug = ?';
            $params[] = trim((string)$_GET['clinic']);
        }
        if (!empty($_GET['from'])) {
            $sql .= ' AND e.spent_at >= ?';
            $params[] = (new DateTimeImmutable((string)$_GET['from']))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        }
        $sql .= ' ORDER BY e.spent_at DESC LIMIT 500';
        $query = $db->prepare($sql);
        $query->execute($params);
        $expenses = $query->fetchAll();
        foreach ($expenses as &$expense) {
            $expense['spent_at'] = pc_iso($expense['spent_at']);
            $expense['clinics'] = $expense['clinic_id'] === null
                ? null
                : ['id' => $expense['clinic_id'], 'name' => $expense['clinic_name'], 'slug' => $expense['clinic_slug']];
            unset($expense['clinic_id'], $expense['clinic_name'], $expense['clinic_slug']);
        }
        unset($expense);
        pc_json(['expenses' => $expenses]);
    }
    if ($action === 'expenses' && $method === 'POST') {
        pc_staff($user);
        $body = pc_body();
        $category = pc_required($body, 'category', 80);
        $description = pc_required($body, 'description', 255);
        $amount = $body['amount'] ?? null;
        if (!is_numeric($amount) || (float)$amount <= 0) {
            throw new ApiError('Enter an expense amount greater than zero.');
        }
        try {
            $spentAt = (new DateTimeImmutable(pc_required($body, 'spent_at')))
                ->setTimezone(new DateTimeZone('UTC'));
        } catch (Throwable) {
            throw new ApiError('Enter a valid expense date.');
        }
        $clinicId = null;
        $clinicSlug = trim((string)($body['clinic_slug'] ?? ''));
        if ($clinicSlug !== '') {
            $clinicQuery = $db->prepare('SELECT id FROM clinics WHERE slug = ? AND is_active = 1');
            $clinicQuery->execute([$clinicSlug]);
            $clinicId = $clinicQuery->fetchColumn();
            if (!$clinicId) {
                throw new ApiError('The selected clinic is unavailable.');
            }
        }
        $id = pc_uuid();
        $db->prepare(
            'INSERT INTO expenses (id, clinic_id, entered_by, category, description, amount, spent_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $id,
            $clinicId,
            $user['user_id'],
            $category,
            $description,
            number_format((float)$amount, 2, '.', ''),
            $spentAt->format('Y-m-d H:i:s'),
        ]);
        pc_json(['id' => $id], 201);
    }
    if ($action === 'finance-settings' && $method === 'GET') {
        pc_staff($user);
        $settings = $db->query(
            "SELECT slug, name, default_fee, default_discount_percent, doctor_percentage
             FROM clinics WHERE is_active = 1
             ORDER BY CASE slug
               WHEN 'vatsalya-mapusa' THEN 1 ELSE 2 END, name"
        )->fetchAll();
        pc_json(['clinics' => $settings]);
    }
    if ($action === 'clinic-schedules' && $method === 'PATCH') {
        pc_staff($user);
        $body = pc_body();
        $clinicSlug = trim((string)($body['clinic_slug'] ?? ''));
        $inputSchedules = $body['schedules'] ?? null;
        if ($clinicSlug === '' || !is_array($inputSchedules)) {
            throw new ApiError('Choose a clinic and provide its weekly schedule.');
        }
        $clinicQuery = $db->prepare('SELECT id, name FROM clinics WHERE slug = ? AND is_active = 1 FOR UPDATE');
        $clinicQuery->execute([$clinicSlug]);
        $clinic = $clinicQuery->fetch();
        if (!$clinic) {
            throw new ApiError('The selected clinic was not found.', 404);
        }
        $normalized = [];
        $seenDays = [];
        foreach ($inputSchedules as $schedule) {
            if (!is_array($schedule)) {
                throw new ApiError('Each clinic schedule entry must be an object.');
            }
            $day = filter_var($schedule['day_of_week'] ?? null, FILTER_VALIDATE_INT);
            $opens = trim((string)($schedule['opens_at'] ?? ''));
            $closes = trim((string)($schedule['closes_at'] ?? ''));
            $active = filter_var($schedule['is_active'] ?? false, FILTER_VALIDATE_BOOLEAN);
            if ($day === false || $day < 1 || $day > 7 || isset($seenDays[$day])) {
                throw new ApiError('Each weekday may appear only once in the clinic schedule.');
            }
            $seenDays[$day] = true;
            if (!$active) {
                continue;
            }
            if (!preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $opens)
                || !preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $closes)
                || $opens >= $closes) {
                throw new ApiError('Every active clinic day needs a valid opening time before its closing time.');
            }
            $normalized[$day] = [
                'day_of_week' => $day,
                'opens_at' => $opens . ':00',
                'closes_at' => $closes . ':00',
                'is_active' => true,
            ];
        }
        $overlapQuery = $db->prepare(
            'SELECT c.name FROM clinic_schedules s
             JOIN clinics c ON c.id = s.clinic_id
             WHERE s.clinic_id <> ? AND s.day_of_week = ? AND s.is_active = 1
               AND s.opens_at < ? AND s.closes_at > ? LIMIT 1'
        );
        foreach ($normalized as $schedule) {
            $overlapQuery->execute([
                $clinic['id'],
                $schedule['day_of_week'],
                $schedule['closes_at'],
                $schedule['opens_at'],
            ]);
            $overlap = $overlapQuery->fetchColumn();
            if ($overlap) {
                throw new ApiError(
                    "This time overlaps with {$overlap} on " . ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][$schedule['day_of_week'] - 1] . '. Choose a different clinic time.',
                    409
                );
            }
        }
        $db->beginTransaction();
        try {
            $db->prepare('DELETE FROM clinic_schedules WHERE clinic_id = ?')->execute([$clinic['id']]);
            $insert = $db->prepare(
                'INSERT INTO clinic_schedules (clinic_id, day_of_week, opens_at, closes_at, is_active)
                 VALUES (?, ?, ?, ?, 1)'
            );
            foreach ($normalized as $schedule) {
                $insert->execute([
                    $clinic['id'],
                    $schedule['day_of_week'],
                    $schedule['opens_at'],
                    $schedule['closes_at'],
                ]);
            }
            $db->commit();
        } catch (Throwable $error) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $error;
        }
        pc_json(['ok' => true, 'clinic' => $clinic['name'], 'active_days' => count($normalized)]);
    }
    if ($action === 'finance-settings' && $method === 'PATCH') {
        pc_admin($user);
        $body = pc_body();
        $fee = $body['default_fee'] ?? null;
        $discount = $body['default_discount_percent'] ?? null;
        $doctorPercent = $body['doctor_percentage'] ?? null;
        if (!is_numeric($fee) || (float)$fee < 0
            || !is_numeric($discount) || (float)$discount < 0 || (float)$discount > 100
            || !is_numeric($doctorPercent) || (float)$doctorPercent < 0 || (float)$doctorPercent > 100) {
            throw new ApiError('Enter a valid fee and percentages between 0 and 100.');
        }
        $query = $db->prepare(
            'UPDATE clinics SET default_fee = ?, default_discount_percent = ?, doctor_percentage = ?
             WHERE slug = ? AND is_active = 1'
        );
        $query->execute([
            number_format((float)$fee, 2, '.', ''),
            number_format((float)$discount, 2, '.', ''),
            number_format((float)$doctorPercent, 2, '.', ''),
            $id,
        ]);
        if ($query->rowCount() !== 1) {
            $exists = $db->prepare('SELECT id FROM clinics WHERE slug = ? AND is_active = 1');
            $exists->execute([$id]);
            if (!$exists->fetchColumn()) {
                throw new ApiError('The selected clinic was not found.', 404);
            }
        }
        pc_json(['ok' => true]);
    }
    if ($action === 'calendar' && $method === 'GET') {
        pc_staff($user);
        if (empty($_GET['from']) || empty($_GET['to'])) {
            throw new ApiError('A calendar start and end date are required.');
        }
        $from = (new DateTimeImmutable((string)$_GET['from']))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        $to = (new DateTimeImmutable((string)$_GET['to']))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        $appointments = pc_appointment_rows($db, $user, [
            'from' => $from,
            'to' => $to,
            'ascending' => '1',
            'include_cancelled' => '0',
        ]);
        $taskQuery = $db->prepare(
            'SELECT id, title, notes, due_at, reminder_at, is_complete
             FROM doctor_tasks WHERE due_at >= ? AND due_at < ? ORDER BY due_at'
        );
        $taskQuery->execute([$from, $to]);
        $tasks = pc_iso_rows($taskQuery->fetchAll(), ['due_at', 'reminder_at']);
        foreach ($tasks as &$task) {
            $task['is_complete'] = (bool)$task['is_complete'];
        }
        unset($task);
        $clinics = [];
        if ($user['role'] === 'admin') {
            $clinics = $db->query(
                "SELECT id, slug, name, max_daily_bookings FROM clinics WHERE is_active = 1
                 ORDER BY CASE slug WHEN 'vatsalya-mapusa' THEN 1 ELSE 2 END, name"
            )->fetchAll();
        }
        pc_json(['appointments' => $appointments, 'tasks' => $tasks, 'clinics' => $clinics]);
    }
    if ($action === 'capacity' && $method === 'PATCH') {
        pc_admin($user);
        $body = pc_body();
        $limit = filter_var($body['max_daily_bookings'] ?? null, FILTER_VALIDATE_INT);
        if ($limit === false || $limit < 1 || $limit > 200) {
            throw new ApiError('Daily appointment limit must be a whole number from 1 to 200.');
        }
        $db->beginTransaction();
        $query = $db->prepare('SELECT id, max_daily_bookings FROM clinics WHERE slug = ? AND is_active = 1 FOR UPDATE');
        $query->execute([$id]);
        $clinic = $query->fetch();
        if (!$clinic) {
            $db->rollBack();
            throw new ApiError('The selected clinic is not available.', 404);
        }
        $db->prepare('UPDATE clinics SET max_daily_bookings = ? WHERE id = ?')->execute([$limit, $clinic['id']]);
        $db->prepare(
            'INSERT INTO clinic_capacity_changes (id, clinic_id, changed_by, previous_limit, new_limit)
             VALUES (?, ?, ?, ?, ?)'
        )->execute([pc_uuid(), $clinic['id'], $user['user_id'], $clinic['max_daily_bookings'], $limit]);
        $db->commit();
        pc_json(['max_daily_bookings' => $limit]);
    }
    if ($action === 'tasks' && $method === 'POST') {
        pc_staff($user);
        $body = pc_body();
        $title = pc_required($body, 'title', 160);
        if (mb_strlen($title) < 2) {
            throw new ApiError('Enter a task title with at least two characters.');
        }
        try {
            $due = (new DateTimeImmutable(pc_required($body, 'due_at')))->setTimezone(new DateTimeZone('UTC'));
            $reminder = !empty($body['reminder_at'])
                ? (new DateTimeImmutable((string)$body['reminder_at']))->setTimezone(new DateTimeZone('UTC'))
                : null;
        } catch (Throwable) {
            throw new ApiError('Enter a valid task due date and reminder time.');
        }
        $taskId = pc_uuid();
        $db->prepare(
            'INSERT INTO doctor_tasks (id, created_by, title, notes, due_at, reminder_at)
             VALUES (?, ?, ?, ?, ?, ?)'
        )->execute([
            $taskId,
            $user['user_id'],
            $title,
            trim((string)($body['notes'] ?? '')),
            $due->format('Y-m-d H:i:s'),
            $reminder?->format('Y-m-d H:i:s'),
        ]);
        pc_json([
            'task' => [
                'id' => $taskId,
                'title' => $title,
                'notes' => trim((string)($body['notes'] ?? '')),
                'due_at' => pc_iso($due->format('Y-m-d H:i:s')),
                'reminder_at' => $reminder ? pc_iso($reminder->format('Y-m-d H:i:s')) : null,
                'is_complete' => false,
            ],
        ], 201);
    }
    if ($action === 'task' && $method === 'PATCH') {
        pc_staff($user);
        $body = pc_body();
        $complete = filter_var($body['is_complete'] ?? null, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        if ($complete === null) {
            throw new ApiError('Choose whether the task is complete.');
        }
        $ownerQuery = $db->prepare('SELECT created_by FROM doctor_tasks WHERE id = ?');
        $ownerQuery->execute([$id]);
        $owner = $ownerQuery->fetchColumn();
        if (!$owner) {
            throw new ApiError('Task not found.', 404);
        }
        if ($owner !== $user['user_id']) {
            throw new ApiError('You can only update tasks you created.', 403);
        }
        $query = $db->prepare('UPDATE doctor_tasks SET is_complete = ?, completed_at = ? WHERE id = ?');
        $query->execute([$complete ? 1 : 0, $complete ? gmdate('Y-m-d H:i:s') : null, $id]);
        if ($query->rowCount() !== 1) {
            $exists = $db->prepare('SELECT id FROM doctor_tasks WHERE id = ?');
            $exists->execute([$id]);
            if (!$exists->fetchColumn()) {
                throw new ApiError('Task not found.', 404);
            }
        }
        pc_json(['ok' => true]);
    }
    throw new ApiError('API route not found.', 404);
}

require_once __DIR__ . '/multi_tenant.php';

try {
    $origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    $configFile = __DIR__ . '/config.php';
    if (!is_file($configFile)) {
        throw new ApiError('The Hostinger API is not configured. Copy config.example.php to config.php and set server credentials.', 503);
    }
    $config = require $configFile;
    $apiBaseUrl = (string)($config['api_base_url'] ?? '');
    if (empty($config['database']['name']) || str_starts_with((string)$config['database']['name'], 'YOUR_')
        || empty($config['database']['host']) || empty($config['database']['user']) || empty($config['database']['password'])
        || str_starts_with((string)($config['database']['password'] ?? ''), 'REPLACE_')
        || strlen((string)($config['app_key'] ?? '')) < 32
        || str_starts_with((string)($config['app_key'] ?? ''), 'REPLACE_')
        || str_contains($apiBaseUrl, 'your-domain')
        || filter_var($apiBaseUrl, FILTER_VALIDATE_URL) === false
        || parse_url($apiBaseUrl, PHP_URL_SCHEME) !== 'https'
        || !is_array($config['allowed_origins'] ?? null)) {
        throw new ApiError('The Hostinger database and application key must be configured on the server.', 503);
    }
    $dbConfig = $config['database'];
    $db = new PDO(
        'mysql:host=' . $dbConfig['host'] . ';dbname=' . $dbConfig['name'] . ';charset=' . ($dbConfig['charset'] ?? 'utf8mb4'),
        $dbConfig['user'],
        $dbConfig['password'],
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]
    );
    $db->exec("SET time_zone = '+00:00'");
    $allowed = $config['allowed_origins'] ?? [];
    $originAllowed = $origin !== '' && in_array($origin, $allowed, true);
    if (!$originAllowed && $origin !== '') {
        $originScheme = parse_url($origin, PHP_URL_SCHEME);
        $originHost = parse_url($origin, PHP_URL_HOST);
        $originPort = parse_url($origin, PHP_URL_PORT);
        if ($originScheme === 'https' && is_string($originHost) && $originPort === null) {
            $domainQuery = $db->prepare(
                'SELECT 1 FROM tenant_domains d JOIN tenants t ON t.id = d.tenant_id
                 WHERE d.hostname = ? AND d.is_verified = 1 AND t.is_active = 1 LIMIT 1'
            );
            $domainQuery->execute([strtolower($originHost)]);
            $originAllowed = (bool)$domainQuery->fetchColumn();
        }
        if (!$originAllowed && $originScheme === 'https' && is_string($originHost) && $originPort === null) {
            $publicActionMethods = [
                'tenant-context' => ['GET'],
                'public-appointment-slots' => ['GET'],
                'public-appointment-booking' => ['POST'],
            ];
            $action = (string)($_GET['action'] ?? '');
            $method = strtoupper((string)(
                $_SERVER['HTTP_ACCESS_CONTROL_REQUEST_METHOD']
                ?? $_SERVER['REQUEST_METHOD']
                ?? 'GET'
            ));
            $tenantSlug = trim((string)($_GET['tenant_slug'] ?? ''));
            $siteSlug = trim((string)($_GET['site_slug'] ?? ''));
            $publicTenant = $siteSlug !== ''
                ? pc_mt_public_site_by_path($db, $siteSlug)
                : pc_mt_public_tenant_by_slug($db, $tenantSlug);
            if (
                in_array($method, $publicActionMethods[$action] ?? [], true)
                && $publicTenant !== null
            ) {
                $originAllowed = true;
            }
        }
    }
    if ($origin !== '' && !$originAllowed) {
        throw new ApiError('This website is not allowed to use the API.', 403);
    }
    if ($originAllowed) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
    }
    header('Access-Control-Allow-Headers: Authorization, Content-Type, X-Partner-Key, X-Reminder-Secret, X-Tenant-ID');
    header('Access-Control-Allow-Methods: GET, POST, PATCH, PUT, DELETE, OPTIONS');
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
    pc_route($db, $config);
} catch (ApiError $error) {
    pc_json(['error' => $error->getMessage()], $error->status);
} catch (Throwable $error) {
    error_log('Clinic API failure: ' . $error->getMessage());
    pc_json(['error' => 'The server could not complete this request. Please try again or contact the administrator.'], 500);
}
