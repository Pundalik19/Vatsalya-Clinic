<?php
declare(strict_types=1);

function pc_mt_module_map(): array
{
    return [
        'patients' => ['table' => 'patients', 'permission' => 'patients', 'resource' => 'patient'],
        'appointments' => ['table' => 'appointments', 'permission' => 'appointments', 'resource' => 'appointment'],
        'visits' => ['table' => 'patient_records', 'permission' => 'visits', 'resource' => 'visit'],
        'revenue' => ['table' => 'revenue_entries', 'permission' => 'revenue', 'resource' => 'revenue_entry'],
        'prescriptions' => ['table' => 'prescriptions', 'permission' => 'prescriptions', 'resource' => 'prescription'],
        'expenses' => ['table' => 'expenses', 'permission' => 'expenses', 'resource' => 'expense'],
        'seminars' => ['table' => 'seminars', 'permission' => 'seminars', 'resource' => 'seminar'],
    ];
}

function pc_mt_string(array $body, string $key, int $maxLength, bool $required = true): ?string
{
    $value = trim((string)($body[$key] ?? ''));
    if ($required && $value === '') {
        throw new ApiError("Enter a valid {$key}.");
    }
    if (mb_strlen($value) > $maxLength) {
        throw new ApiError("The {$key} must be no more than {$maxLength} characters.");
    }
    return $value === '' ? null : $value;
}

function pc_mt_clinic(PDO $db, string $tenantId, string $clinicId): array
{
    $query = $db->prepare(
        'SELECT id, name, default_fee, default_discount_percent, doctor_percentage
         FROM clinics
         WHERE tenant_id = ? AND is_active = 1 AND (id = ? OR slug = ?)
         LIMIT 1'
    );
    $query->execute([$tenantId, $clinicId, $clinicId]);
    $clinic = $query->fetch();
    if (!$clinic) {
        throw new ApiError('The selected clinic is not available in this workspace.', 404);
    }
    return $clinic;
}

function pc_mt_patient_exists(PDO $db, string $tenantId, string $patientId): bool
{
    $query = $db->prepare('SELECT 1 FROM patients WHERE id = ? AND tenant_id = ?');
    $query->execute([$patientId, $tenantId]);
    return (bool)$query->fetchColumn();
}

function pc_mt_validate_appointment_slot(
    PDO $db,
    string $tenantId,
    string $clinicId,
    string $appointmentAt,
    ?string $excludeAppointmentId = null,
): void {
    $clinicLock = $db->prepare(
        'SELECT slot_duration_minutes, appointments_per_slot FROM clinics
         WHERE id = ? AND tenant_id = ? AND is_active = 1 FOR UPDATE'
    );
    $clinicLock->execute([$clinicId, $tenantId]);
    $clinicSettings = $clinicLock->fetch();
    if (!$clinicSettings) {
        throw new ApiError('The selected clinic is not available in this workspace.', 404);
    }
    $slotMinutes = (int)$clinicSettings['slot_duration_minutes'];
    $slotCapacity = (int)$clinicSettings['appointments_per_slot'];
    if (!in_array($slotMinutes, [15, 30], true) || $slotCapacity < 1 || $slotCapacity > 100) {
        throw new ApiError('The clinic appointment settings are invalid. Please contact the clinic.', 503);
    }

    $appointmentUtc = new DateTimeImmutable($appointmentAt, new DateTimeZone('UTC'));
    $localStart = $appointmentUtc->setTimezone(new DateTimeZone('Asia/Kolkata'));
    if ($localStart->format('s') !== '00' || $localStart->format('u') !== '000000') {
        throw new ApiError('Choose an appointment time on a clinic slot.', 422);
    }
    $localEnd = $localStart->modify("+{$slotMinutes} minutes");
    $scheduleQuery = $db->prepare(
        'SELECT opens_at FROM clinic_schedules
         WHERE tenant_id = ? AND clinic_id = ? AND day_of_week = ? AND is_active = 1
           AND opens_at <= ? AND closes_at >= ? LIMIT 1'
    );
    $scheduleQuery->execute([
        $tenantId,
        $clinicId,
        (int)$localStart->format('N'),
        $localStart->format('H:i:s'),
        $localEnd->format('H:i:s'),
    ]);
    $schedule = $scheduleQuery->fetch();
    if (!$schedule) {
        throw new ApiError('The selected time is outside this clinic’s saved schedule.', 422);
    }
    [$openHour, $openMinute] = array_map('intval', explode(':', substr((string)$schedule['opens_at'], 0, 5)));
    $minutesFromOpen = ((int)$localStart->format('H') * 60 + (int)$localStart->format('i'))
        - ($openHour * 60 + $openMinute);
    if ($minutesFromOpen < 0 || $minutesFromOpen % $slotMinutes !== 0) {
        throw new ApiError("Choose a clinic's {$slotMinutes}-minute appointment slot.", 422);
    }

    $slotStartUtc = $appointmentUtc->format('Y-m-d H:i:s');
    $slotEndUtc = $localEnd->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    $blockQuery = $db->prepare(
        'SELECT 1 FROM appointment_blocks
         WHERE tenant_id = ? AND (clinic_id IS NULL OR clinic_id = ?)
           AND starts_at < ? AND ends_at > ? LIMIT 1'
    );
    $blockQuery->execute([$tenantId, $clinicId, $slotEndUtc, $slotStartUtc]);
    if ($blockQuery->fetchColumn()) {
        throw new ApiError('The doctor is unavailable at the selected time. Choose another slot.', 409);
    }

    $excludeSql = $excludeAppointmentId === null ? '' : ' AND id <> ?';
    $count = $db->prepare(
        "SELECT COUNT(*) FROM appointments
         WHERE tenant_id = ? AND clinic_id = ? AND appointment_at >= ? AND appointment_at < ?
           AND status IN ('confirmed', 'completed', 'no_show'){$excludeSql}"
    );
    $countParams = [$tenantId, $clinicId, $slotStartUtc, $slotEndUtc];
    if ($excludeAppointmentId !== null) {
        $countParams[] = $excludeAppointmentId;
    }
    $count->execute($countParams);
    if ((int)$count->fetchColumn() >= $slotCapacity) {
        throw new ApiError('This appointment slot is full. Please choose another time.', 409);
    }
}

function pc_mt_datetime(array $body, string $key): string
{
    $value = pc_mt_string($body, $key, 40);
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/', (string)$value, $parts)) {
        throw new ApiError("Enter a valid {$key}.");
    }
    $normalized = sprintf(
        '%04d-%02d-%02d %02d:%02d:%02d',
        (int)$parts[1],
        (int)$parts[2],
        (int)$parts[3],
        (int)$parts[4],
        (int)$parts[5],
        (int)($parts[6] ?? 0),
    );
    $local = DateTimeImmutable::createFromFormat(
        '!Y-m-d H:i:s',
        $normalized,
        new DateTimeZone('Asia/Kolkata'),
    );
    $errors = DateTimeImmutable::getLastErrors();
    if (
        $local === false
        || $local->format('Y-m-d H:i:s') !== $normalized
        || ($errors !== false && ($errors['warning_count'] > 0 || $errors['error_count'] > 0))
    ) {
        throw new ApiError("Enter a valid {$key}.");
    }
    return $local->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
}

function pc_mt_date(array $body, string $key): ?string
{
    $value = pc_mt_string($body, $key, 10, false);
    if ($value === null) {
        return null;
    }
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
    $errors = DateTimeImmutable::getLastErrors();
    if (
        $date === false
        || $date->format('Y-m-d') !== $value
        || ($errors !== false && ($errors['warning_count'] > 0 || $errors['error_count'] > 0))
    ) {
        throw new ApiError('Enter the date of birth as a valid YYYY-MM-DD date.');
    }
    if ($value > (new DateTimeImmutable('today', new DateTimeZone('Asia/Kolkata')))->format('Y-m-d')) {
        throw new ApiError('Date of birth cannot be in the future.');
    }
    return $value;
}

function pc_mt_audited_mutation(
    PDO $db,
    array $user,
    array $tenant,
    array $config,
    string $action,
    string $resource,
    string &$id,
    array $fields,
    callable $mutation,
): mixed {
    $db->beginTransaction();
    try {
        $result = $mutation();
        pc_mt_audit($db, $user, $tenant, $action, $resource, $id, $fields, $config);
        $db->commit();
        return $result;
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $error;
    }
}

function pc_mt_create_patient(PDO $db, array $user, array $tenant, array $config, array $body): never
{
    $id = '';
    $clinicId = trim((string)($body['clinic_id'] ?? $body['clinic_slug'] ?? ''));
    if ($clinicId !== '') {
        $clinicId = (string)pc_mt_clinic($db, $tenant['id'], $clinicId)['id'];
    }
    $dob = pc_mt_date($body, 'date_of_birth');
    $name = pc_mt_string($body, 'full_name', 120);
    $phone = pc_mt_string($body, 'phone', 32, false);
    $email = pc_mt_string($body, 'email', 254, false);
    if ($email !== null && filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
        throw new ApiError('Enter a valid email address.');
    }
    $age = $body['age_years'] ?? null;
    $validatedAge = $age === null ? null : filter_var($age, FILTER_VALIDATE_INT);
    if ($age !== null && ($validatedAge === false || (int)$age < 0 || (int)$age > 130)) {
        throw new ApiError('Enter a valid patient age.');
    }
    $patientCode = 'PT-' . strtoupper(bin2hex(random_bytes(5)));
    pc_mt_audited_mutation(
        $db, $user, $tenant, $config, 'patient.created', 'patient', $id,
        ['full_name', 'phone', 'email', 'date_of_birth', 'age_years', 'clinic_id'],
        static function () use ($db, &$id, $patientCode, $user, $tenant, $name, $phone, $email, $dob, $age, $clinicId): void {
            $insert = $db->prepare(
                'INSERT INTO patients
                 (tenant_id, patient_code, created_by, full_name, phone, email, date_of_birth, age_years, clinic_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $insert->execute([
                $tenant['id'], $patientCode, $user['user_id'], $name, $phone, $email, $dob,
                $age === null ? null : (int)$age, $clinicId === '' ? null : $clinicId,
            ]);
            $id = (string)$db->lastInsertId();
        },
    );
    pc_json(['patient' => ['id' => $id, 'patient_code' => $patientCode]], 201);
}

function pc_mt_create_appointment(PDO $db, array $user, array $tenant, array $config, array $body): never
{
    $id = '';
    $clinicId = pc_mt_string($body, 'clinic_id', 36);
    $patientId = pc_mt_string($body, 'patient_id', 36, false);
    $clinicId = (string)pc_mt_clinic($db, $tenant['id'], (string)$clinicId)['id'];
    $patientName = null;
    $patientPhone = null;
    $patientEmail = null;
    $patientBirthDate = null;
    $patientCode = null;
    if ($patientId !== null) {
        if (!pc_mt_patient_exists($db, $tenant['id'], $patientId)) {
            throw new ApiError('The selected patient is not available in this clinic.', 404);
        }
    } else {
        pc_mt_require_permission($db, $user, 'patients.create');
        $patientName = pc_mt_string($body, 'patient_name', 120);
        $patientPhone = pc_mt_string($body, 'patient_phone', 32, false);
        $patientEmail = pc_mt_string($body, 'patient_email', 254, false);
        if ($patientEmail !== null && filter_var($patientEmail, FILTER_VALIDATE_EMAIL) === false) {
            throw new ApiError('Enter a valid patient email address.');
        }
        if ($patientPhone !== null && strlen(preg_replace('/\D+/', '', $patientPhone) ?? '') < 8) {
            throw new ApiError('Enter a valid patient mobile number or leave it blank.');
        }
        $patientBirthDate = pc_mt_date(['date_of_birth' => $body['patient_date_of_birth'] ?? null], 'date_of_birth');
        $patientCode = 'PT-' . strtoupper(bin2hex(random_bytes(5)));
    }
    $appointmentAt = pc_mt_datetime($body, 'appointment_at');
    $service = (string)($body['service_type'] ?? 'OPD');
    if (!in_array($service, ['OPD', 'ENDOSCOPY', 'MINOR_S1', 'MAJOR_S2'], true)) {
        throw new ApiError('Choose a valid appointment service.');
    }
    $specialty = pc_mt_string($body, 'specialty', 20);
    if (!in_array($specialty, ['gynecologist', 'pediatrician', 'ophthalmologist'], true)) {
        throw new ApiError('Choose a valid clinic appointment specialty.');
    }
    $doctorId = pc_mt_string($body, 'doctor_user_id', 36);
    $doctorQuery = $db->prepare(
        'SELECT clinical_specialty FROM tenant_memberships
         WHERE tenant_id = ? AND user_id = ? AND role = \'doctor\' AND is_active = 1'
    );
    $doctorQuery->execute([$tenant['id'], $doctorId]);
    $doctorSpecialty = $doctorQuery->fetchColumn();
    if ($doctorSpecialty === false || !in_array($doctorSpecialty, [$specialty, 'both'], true)) {
        throw new ApiError('Choose an active doctor assigned to the selected specialty.', 422);
    }
    $appointmentUtc = new DateTimeImmutable($appointmentAt, new DateTimeZone('UTC'));
    if ($appointmentUtc <= new DateTimeImmutable('now', new DateTimeZone('UTC'))) {
        throw new ApiError('Appointments must be scheduled for a future time.');
    }
    $appointmentLocal = $appointmentUtc->setTimezone(new DateTimeZone('Asia/Kolkata'));
    if ($appointmentLocal->format('s') !== '00' || $appointmentLocal->format('u') !== '000000') {
        throw new ApiError('Choose an appointment time on a clinic slot.');
    }
    $id = '';
    $fields = ['clinic_id', 'patient_id', 'appointment_at', 'service_type', 'specialty', 'doctor_user_id'];
    if ($patientId === null) {
        $fields = array_merge($fields, ['patient_name', 'patient_phone', 'patient_email', 'patient_date_of_birth']);
    }
    pc_mt_audited_mutation(
        $db, $user, $tenant, $config, 'appointment.created', 'appointment', $id,
        $fields,
        static function () use (
            $db, $config, &$id, &$patientId, $tenant, $user, $clinicId, $patientName, $patientPhone,
            $patientEmail, $patientBirthDate, &$patientCode, $appointmentAt, $service, $specialty, $doctorId
        ): void {
            pc_mt_validate_appointment_slot($db, (string)$tenant['id'], $clinicId, $appointmentAt);
            if ($patientId === null) {
                $patientInsert = $db->prepare(
                    'INSERT INTO patients
                     (tenant_id, patient_code, created_by, full_name, phone, email, date_of_birth, clinic_id)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
                );
                $patientInsert->execute([
                    $tenant['id'], $patientCode, $user['user_id'], $patientName, $patientPhone,
                    $patientEmail, $patientBirthDate, $clinicId,
                ]);
                $patientId = (string)$db->lastInsertId();
                pc_mt_audit(
                    $db,
                    $user,
                    $tenant,
                    'patient.created',
                    'patient',
                    $patientId,
                    ['full_name', 'phone', 'email', 'date_of_birth', 'clinic_id'],
                    $config,
                );
            }
            $insert = $db->prepare(
                'INSERT INTO appointments
                 (tenant_id, clinic_id, patient_id, created_by, appointment_at, service_type, specialty, doctor_user_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $insert->execute([
                $tenant['id'], $clinicId, $patientId, $user['user_id'], $appointmentAt, $service, $specialty, $doctorId,
            ]);
            $id = (string)$db->lastInsertId();
        },
    );
    pc_json(['id' => $id, 'patient_id' => $patientId, 'patient_code' => $patientCode], 201);
}

function pc_mt_create_visit(PDO $db, array $user, array $tenant, array $config, array $body): never
{
    $id = '';
    $patientId = pc_mt_string($body, 'patient_id', 36, false);
    $clinicId = pc_mt_string($body, 'clinic_id', 36);
    $clinic = pc_mt_clinic($db, $tenant['id'], (string)$clinicId);
    $clinicId = (string)$clinic['id'];
    if ($patientId !== null && !pc_mt_patient_exists($db, $tenant['id'], $patientId)) {
        throw new ApiError('The selected patient is not available in this clinic.', 404);
    }
    $patientName = pc_mt_string($body, 'patient_name', 120, $patientId === null);
    $patientPhone = pc_mt_string($body, 'patient_phone', 32, false);
    $patientEmail = pc_mt_string($body, 'patient_email', 254, false);
    if ($patientName !== null && mb_strlen($patientName) < 2) {
        throw new ApiError('Enter a patient name between 2 and 120 characters.');
    }
    if ($patientPhone !== null && preg_match('/^\+?[0-9 ()-]{8,32}$/', $patientPhone) !== 1) {
        throw new ApiError('Enter a valid patient mobile number.');
    }
    if ($patientEmail !== null && filter_var($patientEmail, FILTER_VALIDATE_EMAIL) === false) {
        throw new ApiError('Enter a valid email address.');
    }
    $birthDate = pc_mt_date($body, 'date_of_birth');
    $height = pc_optional_measurement($body['height_cm'] ?? null, 'height in centimetres', 300);
    $weight = pc_optional_measurement($body['weight_kg'] ?? null, 'weight in kilograms', 700);
    $relationship = pc_mt_string($body, 'relationship', 80, false) ?? 'self';
    $fields = [];
    foreach (['chief_complaint', 'history', 'diagnosis', 'treatment_plan', 'clinical_notes'] as $field) {
        $fields[$field] = pc_mt_string($body, $field, 10000, false) ?? '';
    }
    $visitedAt = pc_mt_datetime($body, 'visited_at');
    $caseType = $body['case_type_id'] ?? null;
    if ($caseType !== null && $caseType !== '') {
        if (!filter_var($caseType, FILTER_VALIDATE_INT)) {
            throw new ApiError('Choose a valid visit category.');
        }
        $caseQuery = $db->prepare('SELECT 1 FROM case_types WHERE id = ? AND is_active = 1');
        $caseQuery->execute([(int)$caseType]);
        if (!$caseQuery->fetchColumn()) {
            throw new ApiError('The selected visit category is not available.', 404);
        }
    }
    $grossRaw = $body['fee_amount'] ?? null;
    $discountRaw = $body['discount_amount'] ?? 0;
    $paidRaw = $body['amount_paid'] ?? 0;
    if ($grossRaw === null || $grossRaw === '') {
        throw new ApiError('Enter the bill amount for this visit.');
    }
    foreach ([$discountRaw, $paidRaw] as $value) {
        if (!is_numeric($value) || !is_finite((float)$value) || (float)$value < 0 || (float)$value > 9999999999.99) {
            throw new ApiError('Enter valid non-negative bill, discount, and paid amounts.');
        }
    }
    if (
        !is_numeric($grossRaw) || !is_finite((float)$grossRaw)
        || (float)$grossRaw < 0 || (float)$grossRaw > 9999999999.99
    ) {
        throw new ApiError('Enter a valid non-negative bill amount.');
    }
    $gross = round((float)$grossRaw, 2);
    if ($gross <= 0.0) {
        throw new ApiError('The bill amount must be greater than zero.');
    }
    $discount = round((float)$discountRaw, 2);
    $paid = round((float)$paidRaw, 2);
    if ($discount > $gross || $paid > $gross - $discount) {
        throw new ApiError('The discount or amount received exceeds the bill total.');
    }
    $net = round($gross - $discount, 2);
    $balance = round($net - $paid, 2);
    $paymentMode = pc_mt_string($body, 'payment_mode', 16, false);
    if ($paid > 0 && !in_array($paymentMode, ['cash', 'online'], true)) {
        throw new ApiError('Choose cash or online as the payment mode.');
    }
    $paidAt = null;
    if ($paid > 0) {
        $paidAt = isset($body['payment_date']) && $body['payment_date'] !== ''
            ? pc_mt_datetime($body, 'payment_date')
            : gmdate('Y-m-d H:i:s');
    }
    $caseName = 'Consultation';
    if ($caseType !== null && $caseType !== '') {
        $caseNameQuery = $db->prepare('SELECT name FROM case_types WHERE id = ? AND is_active = 1');
        $caseNameQuery->execute([(int)$caseType]);
        $caseName = (string)$caseNameQuery->fetchColumn();
    }
    $description = pc_mt_string($body, 'fee_description', 255, false) ?? $caseName;
    $invoiceNumber = null;
    pc_mt_audited_mutation(
        $db, $user, $tenant, $config, 'visit.created', 'visit', $id,
        ['patient_id', 'patient_name', 'clinic_id', 'visited_at', 'chief_complaint', 'history', 'diagnosis', 'treatment_plan', 'clinical_notes', 'fee_amount', 'discount_amount', 'amount_paid'],
        static function () use (
            $db, &$id, &$patientId, &$invoiceNumber, $tenant, $user, $patientName, $patientPhone, $patientEmail,
            $birthDate, $height, $weight, $relationship, $clinicId, $visitedAt, $caseType, $fields,
            $gross, $discount, $net, $paid, $balance, $paymentMode, $paidAt, $description, $clinic
        ): void {
            if ($patientId === null) {
                $patientCode = 'PT-' . strtoupper(bin2hex(random_bytes(5)));
                $patientInsert = $db->prepare(
                    'INSERT INTO patients
                     (tenant_id, patient_code, created_by, full_name, phone, email, relationship,
                      date_of_birth, clinic_id, height_cm, weight_kg)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                );
                $patientInsert->execute([
                    $tenant['id'], $patientCode, $user['user_id'], $patientName, $patientPhone,
                    $patientEmail, $relationship, $birthDate, $clinicId, $height, $weight,
                ]);
                $patientId = (string)$db->lastInsertId();
            } else {
                $patientUpdate = $db->prepare(
                    'UPDATE patients
                     SET date_of_birth = COALESCE(?, date_of_birth),
                         height_cm = COALESCE(?, height_cm),
                         weight_kg = COALESCE(?, weight_kg)
                     WHERE id = ? AND tenant_id = ?'
                );
                $patientUpdate->execute([$birthDate, $height, $weight, $patientId, $tenant['id']]);
            }
            $insert = $db->prepare(
                'INSERT INTO patient_records
                 (tenant_id, patient_id, clinic_id, case_type_id, created_by, visited_at,
                  chief_complaint, history, diagnosis, treatment_plan, clinical_notes, height_cm, weight_kg)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $insert->execute([
                $tenant['id'], $patientId, $clinicId, $caseType === null || $caseType === '' ? null : (int)$caseType,
                $user['user_id'], $visitedAt, $fields['chief_complaint'], $fields['history'],
                $fields['diagnosis'], $fields['treatment_plan'], $fields['clinical_notes'], $height, $weight,
            ]);
            $id = (string)$db->lastInsertId();
            if ($gross > 0) {
                $invoiceNumber = 'INV-' . date('y') . '-' . strtoupper(bin2hex(random_bytes(4)));
                $doctorPercentage = (float)$clinic['doctor_percentage'];
                $revenueInsert = $db->prepare(
                    'INSERT INTO revenue_entries
                     (tenant_id, invoice_number, clinic_id, patient_id, record_id, entered_by,
                      amount, payment_status, payment_mode, description, paid_at, gross_amount,
                      discount_amount, amount_paid, balance_amount, doctor_percentage, doctor_share)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                );
                $revenueInsert->execute([
                    $tenant['id'], $invoiceNumber, $clinicId, $patientId, $id, $user['user_id'],
                    $net, $balance === 0.0 ? 'paid' : 'pending', $paid > 0 ? $paymentMode : null,
                    $description, $paidAt, $gross, $discount, $paid, $balance, $doctorPercentage,
                    round($paid * $doctorPercentage / 100, 2),
                ]);
            }
            $id = (string)$id;
        },
    );
    $patientCodeQuery = $db->prepare('SELECT patient_code FROM patients WHERE id = ? AND tenant_id = ?');
    $patientCodeQuery->execute([$patientId, $tenant['id']]);
    $patientCode = $patientCodeQuery->fetchColumn();
    if ($patientCode === false) {
        throw new ApiError('The visit was saved, but its patient identifier could not be loaded.', 500);
    }
    pc_json([
        'id' => $id,
        'record_id' => $id,
        'patient_id' => (string)$patientId,
        'patient_code' => (string)$patientCode,
        'bill_created' => $gross > 0,
        'invoice_number' => $invoiceNumber,
        'amount' => $net,
        'amount_paid' => $paid,
        'balance_amount' => $balance,
    ], 201);
}

function pc_mt_create_revenue(PDO $db, array $user, array $tenant, array $config, array $body): never
{
    $clinicId = pc_mt_string($body, 'clinic_id', 36);
    $clinic = pc_mt_clinic($db, $tenant['id'], (string)$clinicId);
    $clinicId = (string)$clinic['id'];
    $patientId = pc_mt_string($body, 'patient_id', 36, false);
    if ($patientId !== null && !pc_mt_patient_exists($db, $tenant['id'], $patientId)) {
        throw new ApiError('The selected patient is not available in this clinic.', 404);
    }
    $recordId = pc_mt_string($body, 'record_id', 36, false);
    if ($recordId !== null) {
        $recordQuery = $db->prepare('SELECT 1 FROM patient_records WHERE id = ? AND tenant_id = ?');
        $recordQuery->execute([$recordId, $tenant['id']]);
        if (!$recordQuery->fetchColumn()) {
            throw new ApiError('The selected visit is not available in this clinic.', 404);
        }
    }
    $grossRaw = $body['gross_amount'] ?? $body['amount'] ?? null;
    $discountRaw = $body['discount_amount'] ?? 0;
    $paidRaw = $body['amount_paid'] ?? 0;
    foreach ([$grossRaw, $discountRaw, $paidRaw] as $value) {
        if (!is_numeric($value) || !is_finite((float)$value) || (float)$value < 0 || (float)$value > 9999999999.99) {
            throw new ApiError('Enter valid non-negative bill, discount, and paid amounts.');
        }
    }
    $gross = round((float)$grossRaw, 2);
    $discount = round((float)$discountRaw, 2);
    $paid = round((float)$paidRaw, 2);
    if ($discount > $gross || $paid > $gross - $discount) {
        throw new ApiError('The discount or amount paid exceeds the bill total.');
    }
    $amount = round($gross - $discount, 2);
    $balance = round($amount - $paid, 2);
    $paymentMode = pc_mt_string($body, 'payment_mode', 16, false);
    if ($paid > 0 && !in_array($paymentMode, ['cash', 'online'], true)) {
        throw new ApiError('Choose cash or online as the payment mode.');
    }
    $id = '';
    $invoice = 'INV-' . date('y') . '-' . strtoupper(bin2hex(random_bytes(4)));
    $description = pc_mt_string($body, 'description', 255) ?? 'Consultation';
    $percentage = (float)$clinic['doctor_percentage'];
    pc_mt_audited_mutation(
        $db, $user, $tenant, $config, 'revenue.created', 'revenue_entry', $id,
        ['clinic_id', 'patient_id', 'gross_amount', 'discount_amount', 'amount_paid', 'description'],
        static function () use (
            $db, &$id, $invoice, $tenant, $user, $clinicId, $patientId, $recordId, $amount,
            $gross, $discount, $paid, $balance, $paymentMode, $description, $percentage
        ): void {
            $insert = $db->prepare(
                'INSERT INTO revenue_entries
                 (tenant_id, invoice_number, clinic_id, patient_id, record_id, entered_by,
                  amount, payment_status, payment_mode, description, paid_at, gross_amount,
                  discount_amount, amount_paid, balance_amount, doctor_percentage, doctor_share)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $insert->execute([
                $tenant['id'], $invoice, $clinicId, $patientId, $recordId, $user['user_id'],
                $amount, $balance === 0.0 && $amount > 0 ? 'paid' : 'pending',
                $paid > 0 ? $paymentMode : null, $description, $paid > 0 ? gmdate('Y-m-d H:i:s') : null,
                $gross, $discount, $paid, $balance, $percentage, round($paid * $percentage / 100, 2),
            ]);
            $id = (string)$db->lastInsertId();
        },
    );
    pc_json(['id' => $id, 'invoice_number' => $invoice], 201);
}

function pc_mt_create_expense(PDO $db, array $user, array $tenant, array $config, array $body): never
{
    $clinicId = pc_mt_string($body, 'clinic_id', 36, false);
    if ($clinicId !== null) {
        $clinicId = (string)pc_mt_clinic($db, $tenant['id'], $clinicId)['id'];
    }
    $amount = $body['amount'] ?? null;
    if (!is_numeric($amount) || !is_finite((float)$amount) || (float)$amount <= 0 || (float)$amount > 9999999999.99) {
        throw new ApiError('Enter a valid positive expense amount.');
    }
    $id = '';
    $category = pc_mt_string($body, 'category', 80);
    $description = pc_mt_string($body, 'description', 255);
    $spentAt = pc_mt_datetime($body, 'spent_at');
    pc_mt_audited_mutation(
        $db, $user, $tenant, $config, 'expense.created', 'expense', $id,
        ['clinic_id', 'category', 'description', 'amount', 'spent_at'],
        static function () use ($db, &$id, $tenant, $user, $clinicId, $category, $description, $amount, $spentAt): void {
            $insert = $db->prepare(
                'INSERT INTO expenses (tenant_id, clinic_id, entered_by, category, description, amount, spent_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?)'
            );
            $insert->execute([$tenant['id'], $clinicId, $user['user_id'], $category, $description, $amount, $spentAt]);
            $id = (string)$db->lastInsertId();
        },
    );
    pc_json(['id' => $id], 201);
}

function pc_mt_create_seminar(PDO $db, array $user, array $tenant, array $config, array $body): never
{
    $id = '';
    $title = pc_mt_string($body, 'title', 160);
    $seminarAt = pc_mt_datetime($body, 'seminar_at');
    $slots = $body['slots'] ?? null;
    if (!filter_var($slots, FILTER_VALIDATE_INT) || (int)$slots < 1 || (int)$slots > 10000) {
        throw new ApiError('Enter a valid seminar capacity.');
    }
    pc_mt_audited_mutation(
        $db, $user, $tenant, $config, 'seminar.created', 'seminar', $id,
        ['title', 'seminar_at', 'slots'],
        static function () use ($db, &$id, $tenant, $user, $title, $seminarAt, $slots): void {
            $insert = $db->prepare(
                'INSERT INTO seminars (tenant_id, title, seminar_at, slots, created_by)
                 VALUES (?, ?, ?, ?, ?)'
            );
            $insert->execute([$tenant['id'], $title, $seminarAt, (int)$slots, $user['user_id']]);
            $id = (string)$db->lastInsertId();
        },
    );
    pc_json(['id' => $id], 201);
}

function pc_mt_prescription_template_items(mixed $items): array
{
    if (!is_array($items) || $items === [] || count($items) > 30) {
        throw new ApiError('A prescription template must contain between 1 and 30 items.');
    }
    $validated = [];
    foreach ($items as $item) {
        if (!is_array($item)) {
            throw new ApiError('Each template item must include a selected medicine and dose.');
        }
        $validated[] = [
            'medicine_id' => pc_mt_string($item, 'medicine_id', 20),
            'dose_id' => pc_mt_string($item, 'dose_id', 20),
            'frequency' => pc_mt_string($item, 'frequency', 100),
            'duration' => pc_mt_string($item, 'duration', 100),
            'instructions' => pc_mt_string($item, 'instructions', 500, false) ?? '',
        ];
    }
    return $validated;
}

function pc_mt_insert_prescription_template_items(
    PDO $db,
    string $tenantId,
    string $templateId,
    array $items
): void {
    $masterQuery = $db->prepare(
        'SELECT m.id, d.id AS dose_id
         FROM tenant_prescription_medicines m
         JOIN tenant_prescription_doses d
           ON d.medicine_id = m.id AND d.tenant_id = m.tenant_id
         WHERE m.id = ? AND d.id = ? AND m.tenant_id = ?
           AND m.is_active = 1 AND d.is_active = 1
         FOR UPDATE'
    );
    $insert = $db->prepare(
        'INSERT INTO tenant_prescription_template_items
         (tenant_id, template_id, medicine_id, dose_id, frequency, duration, instructions, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    foreach ($items as $index => $item) {
        $masterQuery->execute([$item['medicine_id'], $item['dose_id'], $tenantId]);
        if (!$masterQuery->fetch()) {
            throw new ApiError('A template medicine or dose is no longer active in this clinic. Refresh and review the template.');
        }
        $insert->execute([
            $tenantId,
            $templateId,
            $item['medicine_id'],
            $item['dose_id'],
            $item['frequency'],
            $item['duration'],
            $item['instructions'],
            $index + 1,
        ]);
    }
}

function pc_mt_prescription_items(mixed $items): array
{
    if (!is_array($items) || $items === [] || count($items) > 30) {
        throw new ApiError('Add between 1 and 30 prescription items.');
    }
    $validated = [];
    foreach ($items as $item) {
        if (!is_array($item)) {
            throw new ApiError('Each prescription item must include a selected medicine and dose.');
        }
        $validated[] = [
            'medicine_id' => pc_mt_string($item, 'medicine_id', 20),
            'dose_id' => pc_mt_string($item, 'dose_id', 20),
            'frequency' => pc_mt_string($item, 'frequency', 100),
            'duration' => pc_mt_string($item, 'duration', 100),
            'instructions' => pc_mt_string($item, 'instructions', 500, false) ?? '',
        ];
    }
    return $validated;
}

function pc_mt_insert_prescription_items(
    PDO $db,
    string $tenantId,
    string $prescriptionId,
    array $items,
): void {
    $masterQuery = $db->prepare(
        'SELECT m.name, m.strength, m.dosage_form, d.dose_label
         FROM tenant_prescription_medicines m
         JOIN tenant_prescription_doses d
           ON d.medicine_id = m.id AND d.tenant_id = m.tenant_id
         WHERE m.id = ? AND d.id = ? AND m.tenant_id = ?
           AND m.is_active = 1 AND d.is_active = 1
         FOR UPDATE'
    );
    $insert = $db->prepare(
        'INSERT INTO prescription_items
         (tenant_id, prescription_id, medicine_id, dose_id, medicine_name_snapshot,
          strength_snapshot, dosage_form_snapshot, dose_snapshot, frequency, duration,
          instructions, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    foreach ($items as $index => $item) {
        $masterQuery->execute([$item['medicine_id'], $item['dose_id'], $tenantId]);
        $master = $masterQuery->fetch();
        if (!$master) {
            throw new ApiError('One of the selected medicines or doses is no longer active. Refresh and review the prescription.');
        }
        $insert->execute([
            $tenantId,
            $prescriptionId,
            $item['medicine_id'],
            $item['dose_id'],
            $master['name'],
            $master['strength'],
            $master['dosage_form'],
            $master['dose_label'],
            $item['frequency'],
            $item['duration'],
            $item['instructions'],
            $index + 1,
        ]);
    }
}

function pc_mt_prescription_route(PDO $db, array $config, string $action, string $method): bool
{
    if (!in_array($action, [
        'mt-prescription-catalog',
        'mt-prescription-medicines',
        'mt-prescription-doses',
        'mt-prescription-templates',
        'mt-prescriptions',
    ], true)) {
        return false;
    }

    $user = pc_user($db);
    if ($action === 'mt-prescription-catalog' && $method === 'GET') {
        $tenant = pc_mt_require_permission($db, $user, 'prescriptions.view');
        $medicineQuery = $db->prepare(
            'SELECT id, name, strength, dosage_form
             FROM tenant_prescription_medicines
             WHERE tenant_id = ? AND is_active = 1 ORDER BY name, strength'
        );
        $medicineQuery->execute([$tenant['id']]);
        $medicines = $medicineQuery->fetchAll();
        $doseQuery = $db->prepare(
            'SELECT id, medicine_id, dose_label
             FROM tenant_prescription_doses
             WHERE tenant_id = ? AND is_active = 1 ORDER BY medicine_id, dose_label'
        );
        $doseQuery->execute([$tenant['id']]);
        $dosesByMedicine = [];
        foreach ($doseQuery->fetchAll() as $dose) {
            $dosesByMedicine[(string)$dose['medicine_id']][] = [
                'id' => (string)$dose['id'],
                'label' => $dose['dose_label'],
            ];
        }
        foreach ($medicines as &$medicine) {
            $medicine['id'] = (string)$medicine['id'];
            $medicine['doses'] = $dosesByMedicine[(string)$medicine['id']] ?? [];
        }
        unset($medicine);
        pc_json(['medicines' => $medicines]);
    }

    if ($action === 'mt-prescription-templates' && $method === 'GET') {
        $tenant = pc_mt_require_permission($db, $user, 'prescriptions.view');
        $templateQuery = $db->prepare(
            'SELECT id, name, diagnosis, notes
             FROM tenant_prescription_templates
             WHERE tenant_id = ? AND is_active = 1
             ORDER BY name, id LIMIT 200'
        );
        $templateQuery->execute([$tenant['id']]);
        $templates = $templateQuery->fetchAll();
        if ($templates !== []) {
            $ids = array_map(static fn(array $row): string => (string)$row['id'], $templates);
            $placeholders = implode(',', array_fill(0, count($ids), '?'));
            $itemsQuery = $db->prepare(
                'SELECT i.template_id, i.medicine_id, i.dose_id, i.frequency, i.duration, i.instructions,
                        m.name AS medicine_name, m.strength, m.dosage_form, d.dose_label
                 FROM tenant_prescription_template_items i
                 JOIN tenant_prescription_medicines m
                   ON m.id = i.medicine_id AND m.tenant_id = i.tenant_id
                 JOIN tenant_prescription_doses d
                   ON d.id = i.dose_id AND d.medicine_id = i.medicine_id AND d.tenant_id = i.tenant_id
                 WHERE i.tenant_id = ? AND i.template_id IN (' . $placeholders . ')
                 ORDER BY i.template_id, i.sort_order, i.id'
            );
            $itemsQuery->execute([$tenant['id'], ...$ids]);
            $itemsByTemplate = [];
            foreach ($itemsQuery->fetchAll() as $item) {
                $itemsByTemplate[(string)$item['template_id']][] = [
                    'medicine_id' => (string)$item['medicine_id'],
                    'dose_id' => (string)$item['dose_id'],
                    'medicine_name' => $item['medicine_name'],
                    'strength' => $item['strength'],
                    'dosage_form' => $item['dosage_form'],
                    'dose_label' => $item['dose_label'],
                    'frequency' => $item['frequency'],
                    'duration' => $item['duration'],
                    'instructions' => $item['instructions'],
                ];
            }
            foreach ($templates as &$template) {
                $template['id'] = (string)$template['id'];
                $template['items'] = $itemsByTemplate[(string)$template['id']] ?? [];
            }
            unset($template);
        }
        pc_json(['templates' => $templates]);
    }

    if ($action === 'mt-prescription-templates' && $method === 'POST') {
        $tenant = pc_mt_require_permission($db, $user, 'prescriptions.create');
        $body = pc_body();
        $name = pc_mt_string($body, 'name', 120);
        $diagnosis = pc_mt_string($body, 'diagnosis', 255, false) ?? '';
        $notes = pc_mt_string($body, 'notes', 4000, false) ?? '';
        $items = pc_mt_prescription_template_items($body['items'] ?? []);
        $id = '';
        $db->beginTransaction();
        try {
            $insert = $db->prepare(
                'INSERT INTO tenant_prescription_templates
                 (tenant_id, name, diagnosis, notes, created_by)
                 VALUES (?, ?, ?, ?, ?)'
            );
            $insert->execute([$tenant['id'], $name, $diagnosis, $notes, $user['user_id']]);
            $id = (string)$db->lastInsertId();
            pc_mt_insert_prescription_template_items($db, (string)$tenant['id'], $id, $items);
            pc_mt_audit(
                $db,
                $user,
                $tenant,
                'prescription_template.created',
                'prescription_template',
                $id,
                ['name', 'diagnosis', 'notes', 'item_count'],
                $config,
            );
            $db->commit();
        } catch (Throwable $error) {
            if ($db->inTransaction()) $db->rollBack();
            if ($error instanceof PDOException && (int)($error->errorInfo[1] ?? 0) === 1062) {
                throw new ApiError('A prescription template with this name already exists in this clinic.', 409);
            }
            throw $error;
        }
        pc_json(['id' => $id], 201);
    }

    if ($action === 'mt-prescription-templates' && $method === 'PUT') {
        $tenant = pc_mt_require_permission($db, $user, 'prescriptions.update');
        $id = pc_mt_string($_GET, 'id', 20);
        $body = pc_body();
        $name = pc_mt_string($body, 'name', 120);
        $diagnosis = pc_mt_string($body, 'diagnosis', 255, false) ?? '';
        $notes = pc_mt_string($body, 'notes', 4000, false) ?? '';
        $items = pc_mt_prescription_template_items($body['items'] ?? []);
        $db->beginTransaction();
        try {
            $find = $db->prepare(
                'SELECT id FROM tenant_prescription_templates
                 WHERE id = ? AND tenant_id = ? AND is_active = 1 FOR UPDATE'
            );
            $find->execute([$id, $tenant['id']]);
            if (!$find->fetchColumn()) {
                throw new ApiError('This prescription template is not available in this clinic.', 404);
            }
            $db->prepare(
                'UPDATE tenant_prescription_templates SET name = ?, diagnosis = ?, notes = ?
                 WHERE id = ? AND tenant_id = ? AND is_active = 1'
            )->execute([$name, $diagnosis, $notes, $id, $tenant['id']]);
            $db->prepare(
                'DELETE FROM tenant_prescription_template_items WHERE template_id = ? AND tenant_id = ?'
            )->execute([$id, $tenant['id']]);
            pc_mt_insert_prescription_template_items($db, (string)$tenant['id'], $id, $items);
            pc_mt_audit(
                $db,
                $user,
                $tenant,
                'prescription_template.updated',
                'prescription_template',
                $id,
                ['name', 'diagnosis', 'notes', 'items'],
                $config,
            );
            $db->commit();
        } catch (Throwable $error) {
            if ($db->inTransaction()) $db->rollBack();
            if ($error instanceof PDOException && (int)($error->errorInfo[1] ?? 0) === 1062) {
                throw new ApiError('A prescription template with this name already exists in this clinic.', 409);
            }
            throw $error;
        }
        pc_json(['updated' => true]);
    }

    if ($action === 'mt-prescription-templates' && $method === 'DELETE') {
        $tenant = pc_mt_require_permission($db, $user, 'prescriptions.delete');
        $id = pc_mt_string($_GET, 'id', 20);
        $find = $db->prepare(
            'SELECT id FROM tenant_prescription_templates
             WHERE id = ? AND tenant_id = ? AND is_active = 1'
        );
        $find->execute([$id, $tenant['id']]);
        if (!$find->fetchColumn()) {
            throw new ApiError('This prescription template is not available in this clinic.', 404);
        }
        pc_mt_audited_mutation(
            $db,
            $user,
            $tenant,
            $config,
            'prescription_template.archived',
            'prescription_template',
            $id,
            ['is_active'],
            static function () use ($db, $id, $tenant): void {
                $update = $db->prepare(
                    'UPDATE tenant_prescription_templates SET is_active = 0
                     WHERE id = ? AND tenant_id = ? AND is_active = 1'
                );
                $update->execute([$id, $tenant['id']]);
                if ($update->rowCount() !== 1) {
                    throw new ApiError('This prescription template is not available in this clinic.', 404);
                }
            },
        );
        pc_json(['archived' => true]);
    }

    if ($action === 'mt-prescription-medicines' && $method === 'POST') {
        $tenant = pc_mt_require_permission($db, $user, 'prescriptions.master.manage');
        $body = pc_body();
        $name = pc_mt_string($body, 'name', 120);
        $strength = pc_mt_string($body, 'strength', 80, false) ?? '';
        $form = pc_mt_string($body, 'dosage_form', 80, false) ?? '';
        $id = '';
        $db->beginTransaction();
        try {
            $insert = $db->prepare(
                'INSERT INTO tenant_prescription_medicines
                 (tenant_id, name, strength, dosage_form, created_by)
                 VALUES (?, ?, ?, ?, ?)'
            );
            $insert->execute([$tenant['id'], $name, $strength, $form, $user['user_id']]);
            $id = (string)$db->lastInsertId();
            pc_mt_audit($db, $user, $tenant, 'prescription_medicine.created', 'prescription_medicine', $id, ['name', 'strength', 'dosage_form'], $config);
            $db->commit();
        } catch (Throwable $error) {
            if ($db->inTransaction()) $db->rollBack();
            if ($error instanceof PDOException && $error->getCode() === '23000') {
                throw new ApiError('This medicine is already in the clinic master.', 409);
            }
            throw $error;
        }
        pc_json(['id' => $id], 201);
    }

    if ($action === 'mt-prescription-doses' && $method === 'POST') {
        $tenant = pc_mt_require_permission($db, $user, 'prescriptions.master.manage');
        $body = pc_body();
        $medicineId = pc_mt_string($body, 'medicine_id', 20);
        $label = pc_mt_string($body, 'dose_label', 80);
        $medicineQuery = $db->prepare(
            'SELECT id FROM tenant_prescription_medicines
             WHERE id = ? AND tenant_id = ? AND is_active = 1'
        );
        $medicineQuery->execute([$medicineId, $tenant['id']]);
        if (!$medicineQuery->fetchColumn()) {
            throw new ApiError('Choose an active medicine from this clinic’s master.', 404);
        }
        $id = '';
        $db->beginTransaction();
        try {
            $insert = $db->prepare(
                'INSERT INTO tenant_prescription_doses
                 (tenant_id, medicine_id, dose_label, created_by)
                 VALUES (?, ?, ?, ?)'
            );
            $insert->execute([$tenant['id'], $medicineId, $label, $user['user_id']]);
            $id = (string)$db->lastInsertId();
            pc_mt_audit($db, $user, $tenant, 'prescription_dose.created', 'prescription_dose', $id, ['medicine_id', 'dose_label'], $config);
            $db->commit();
        } catch (Throwable $error) {
            if ($db->inTransaction()) $db->rollBack();
            if ($error instanceof PDOException && $error->getCode() === '23000') {
                throw new ApiError('This dose option is already in the selected medicine master.', 409);
            }
            throw $error;
        }
        pc_json(['id' => $id], 201);
    }

    if ($action === 'mt-prescriptions' && $method === 'GET') {
        $tenant = pc_mt_require_permission($db, $user, 'prescriptions.view');
        pc_mt_require_permission($db, $user, 'patients.view');
        $patientId = pc_mt_string($_GET, 'patient_id', 36, false);
        if ($patientId !== null && !pc_mt_patient_exists($db, $tenant['id'], $patientId)) {
            throw new ApiError('The selected patient is not available in this clinic.', 404);
        }
        $filter = $patientId === null ? '' : ' AND rx.patient_id = ?';
        $params = $patientId === null ? [$tenant['id']] : [$tenant['id'], $patientId];
        $query = $db->prepare(
            'SELECT rx.id, rx.tenant_id, rx.clinic_id, rx.patient_id, rx.visit_id,
                    rx.prescribed_by, rx.prescribed_at, rx.diagnosis, rx.notes,
                    p.full_name AS patient_name, p.patient_code, p.date_of_birth,
                    c.name AS clinic_name, d.full_name AS prescriber_name
             FROM prescriptions rx
             JOIN patients p ON p.id = rx.patient_id AND p.tenant_id = rx.tenant_id
             JOIN clinics c ON c.id = rx.clinic_id AND c.tenant_id = rx.tenant_id
             JOIN profiles d ON d.user_id = rx.prescribed_by
             WHERE rx.tenant_id = ?' . $filter . '
             ORDER BY rx.prescribed_at DESC, rx.id DESC LIMIT 100'
        );
        $query->execute($params);
        $prescriptions = $query->fetchAll();
        if ($prescriptions !== []) {
            $ids = array_map(static fn(array $row): string => (string)$row['id'], $prescriptions);
            $placeholders = implode(',', array_fill(0, count($ids), '?'));
            $itemsQuery = $db->prepare(
                'SELECT prescription_id, medicine_id, dose_id, medicine_name_snapshot AS medicine_name,
                        strength_snapshot AS strength, dosage_form_snapshot AS dosage_form,
                        dose_snapshot AS dose_label, frequency, duration, instructions, sort_order
                 FROM prescription_items
                 WHERE tenant_id = ? AND prescription_id IN (' . $placeholders . ')
                 ORDER BY prescription_id, sort_order, id'
            );
            $itemsQuery->execute([$tenant['id'], ...$ids]);
            $itemsByPrescription = [];
            foreach ($itemsQuery->fetchAll() as $item) {
                $itemsByPrescription[(string)$item['prescription_id']][] = [
                    'medicine_id' => (string)$item['medicine_id'],
                    'dose_id' => (string)$item['dose_id'],
                    'medicine_name' => $item['medicine_name'],
                    'strength' => $item['strength'],
                    'dosage_form' => $item['dosage_form'],
                    'dose_label' => $item['dose_label'],
                    'frequency' => $item['frequency'],
                    'duration' => $item['duration'],
                    'instructions' => $item['instructions'],
                ];
            }
            foreach ($prescriptions as &$prescription) {
                $prescription['id'] = (string)$prescription['id'];
                $prescription['patient_id'] = (string)$prescription['patient_id'];
                $prescription['clinic_id'] = (string)$prescription['clinic_id'];
                $prescription['items'] = $itemsByPrescription[(string)$prescription['id']] ?? [];
            }
            unset($prescription);
        }
        pc_json(['prescriptions' => $prescriptions]);
    }

    if ($action === 'mt-prescriptions' && $method === 'POST') {
        $tenant = pc_mt_require_permission($db, $user, 'prescriptions.create');
        pc_mt_require_permission($db, $user, 'patients.view');
        $body = pc_body();
        $clinic = pc_mt_clinic($db, $tenant['id'], (string)pc_mt_string($body, 'clinic_id', 36));
        $patientId = (string)pc_mt_string($body, 'patient_id', 20);
        if (!pc_mt_patient_exists($db, $tenant['id'], $patientId)) {
            throw new ApiError('The selected patient is not available in this clinic.', 404);
        }
        $visitId = pc_mt_string($body, 'visit_id', 20, false);
        if ($visitId !== null) {
            pc_mt_require_permission($db, $user, 'visits.view');
            $visitQuery = $db->prepare(
                'SELECT clinic_id FROM patient_records WHERE id = ? AND patient_id = ? AND tenant_id = ?'
            );
            $visitQuery->execute([$visitId, $patientId, $tenant['id']]);
            $visitClinic = $visitQuery->fetchColumn();
            if ($visitClinic === false || (string)$visitClinic !== (string)$clinic['id']) {
                throw new ApiError('Choose a visit for this patient at the selected clinic.', 404);
            }
        }
        $diagnosis = pc_mt_string($body, 'diagnosis', 255, false) ?? '';
        $notes = pc_mt_string($body, 'notes', 4000, false) ?? '';
        $validatedItems = pc_mt_prescription_items($body['items'] ?? null);
        $prescribedAt = gmdate('Y-m-d H:i:s');
        $id = '';
        pc_mt_audited_mutation(
            $db,
            $user,
            $tenant,
            $config,
            'prescription.created',
            'prescription',
            $id,
            ['clinic_id', 'patient_id', 'visit_id', 'diagnosis', 'notes', 'item_count'],
            static function () use (
                $db,
                &$id,
                $tenant,
                $user,
                $clinic,
                $patientId,
                $visitId,
                $prescribedAt,
                $diagnosis,
                $notes,
                $validatedItems
            ): void {
                $insert = $db->prepare(
                    'INSERT INTO prescriptions
                     (tenant_id, clinic_id, patient_id, visit_id, prescribed_by, prescribed_at, diagnosis, notes)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
                );
                $insert->execute([
                    $tenant['id'], $clinic['id'], $patientId, $visitId, $user['user_id'],
                    $prescribedAt, $diagnosis, $notes,
                ]);
                $id = (string)$db->lastInsertId();
                pc_mt_insert_prescription_items($db, (string)$tenant['id'], $id, $validatedItems);
            },
        );
        pc_json(['id' => $id, 'prescribed_at' => $prescribedAt], 201);
    }

    if ($action === 'mt-prescriptions' && $method === 'PUT') {
        $tenant = pc_mt_require_permission($db, $user, 'prescriptions.update');
        pc_mt_require_permission($db, $user, 'patients.view');
        $id = pc_mt_string($_GET, 'id', 20);
        $body = pc_body();
        $diagnosis = pc_mt_string($body, 'diagnosis', 255, false) ?? '';
        $notes = pc_mt_string($body, 'notes', 4000, false) ?? '';
        $items = pc_mt_prescription_items($body['items'] ?? null);
        pc_mt_audited_mutation(
            $db,
            $user,
            $tenant,
            $config,
            'prescription.updated',
            'prescription',
            $id,
            ['diagnosis', 'notes', 'items'],
            static function () use ($db, $user, $tenant, $id, $diagnosis, $notes, $items): void {
                $find = $db->prepare(
                    'SELECT visit_id FROM prescriptions
                     WHERE id = ? AND tenant_id = ? FOR UPDATE'
                );
                $find->execute([$id, $tenant['id']]);
                $prescription = $find->fetch();
                if (!$prescription) {
                    throw new ApiError('This prescription is not available in this clinic.', 404);
                }
                if ($prescription['visit_id'] !== null) {
                    pc_mt_require_permission($db, $user, 'visits.view');
                }
                $db->prepare(
                    'UPDATE prescriptions SET diagnosis = ?, notes = ?
                     WHERE id = ? AND tenant_id = ?'
                )->execute([$diagnosis, $notes, $id, $tenant['id']]);
                $db->prepare(
                    'DELETE FROM prescription_items WHERE prescription_id = ? AND tenant_id = ?'
                )->execute([$id, $tenant['id']]);
                pc_mt_insert_prescription_items($db, (string)$tenant['id'], $id, $items);
            },
        );
        pc_json(['id' => $id, 'updated' => true]);
    }

    throw new ApiError('This prescription operation is not supported.', 405);
}

function pc_mt_report_route(PDO $db, array $config, string $action, string $method): bool
{
    if ($action !== 'mt-clinic-reports') {
        return false;
    }
    if ($method !== 'GET') {
        throw new ApiError('Clinic reports require GET.', 405);
    }

    $user = pc_user($db);
    $tenant = pc_mt_require_permission($db, $user, 'reports.view');
    pc_mt_require_permission($db, $user, 'appointments.view');
    pc_mt_require_permission($db, $user, 'revenue.view');
    pc_mt_require_permission($db, $user, 'expenses.view');

    $fromDate = trim((string)($_GET['start_date'] ?? ''));
    $toDate = trim((string)($_GET['end_date'] ?? ''));
    $zone = new DateTimeZone('Asia/Kolkata');
    $from = DateTimeImmutable::createFromFormat('!Y-m-d', $fromDate, $zone);
    $to = DateTimeImmutable::createFromFormat('!Y-m-d', $toDate, $zone);
    $fromErrors = DateTimeImmutable::getLastErrors();
    $toErrors = DateTimeImmutable::getLastErrors();
    if (
        $from === false || $from->format('Y-m-d') !== $fromDate
        || $to === false || $to->format('Y-m-d') !== $toDate
        || ($fromErrors !== false && ($fromErrors['warning_count'] > 0 || $fromErrors['error_count'] > 0))
        || ($toErrors !== false && ($toErrors['warning_count'] > 0 || $toErrors['error_count'] > 0))
        || $fromDate > $toDate
    ) {
        throw new ApiError('Choose a valid report date range.');
    }
    $rangeStart = $from->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    $rangeEnd = $to->modify('+1 day')->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    $tenantId = (string)$tenant['id'];

    $revenueQuery = $db->prepare(
        'SELECT r.id, r.invoice_number, r.amount, r.gross_amount, r.discount_amount,
                r.amount_paid, r.balance_amount, r.doctor_percentage, r.doctor_share,
                r.description, r.payment_status, r.payment_mode, r.paid_at, r.payment_remarks,
                r.created_at, pr.visited_at, p.full_name AS patient_name,
                p.patient_code, p.phone AS patient_phone,
                c.id AS clinic_id, c.name AS clinic_name
         FROM revenue_entries r
         LEFT JOIN patient_records pr ON pr.id = r.record_id AND pr.tenant_id = r.tenant_id
         LEFT JOIN clinics c ON c.id = r.clinic_id AND c.tenant_id = r.tenant_id
         LEFT JOIN patients p ON p.id = r.patient_id AND p.tenant_id = r.tenant_id
         WHERE r.tenant_id = ? AND ((r.paid_at >= ? AND r.paid_at < ?) OR r.payment_status = \'pending\')
         ORDER BY r.paid_at DESC LIMIT 2500'
    );
    $revenueQuery->execute([$tenantId, $rangeStart, $rangeEnd]);
    $entries = pc_iso_rows($revenueQuery->fetchAll(), ['created_at', 'visited_at', 'paid_at']);
    foreach ($entries as &$entry) {
        $entry['clinics'] = $entry['clinic_id'] === null
            ? null
            : ['id' => (string)$entry['clinic_id'], 'name' => (string)$entry['clinic_name']];
        unset($entry['clinic_id'], $entry['clinic_name']);
    }
    unset($entry);

    $expenseQuery = $db->prepare(
        'SELECT e.id, e.category, e.description, e.amount, e.spent_at,
                c.id AS clinic_id, c.name AS clinic_name
         FROM expenses e
         LEFT JOIN clinics c ON c.id = e.clinic_id AND c.tenant_id = e.tenant_id
         WHERE e.tenant_id = ? AND e.spent_at >= ? AND e.spent_at < ?
         ORDER BY e.spent_at DESC LIMIT 2500'
    );
    $expenseQuery->execute([$tenantId, $rangeStart, $rangeEnd]);
    $expenses = $expenseQuery->fetchAll();
    foreach ($expenses as &$expense) {
        $expense['spent_at'] = pc_iso((string)$expense['spent_at']);
        $expense['clinics'] = $expense['clinic_id'] === null
            ? null
            : ['id' => (string)$expense['clinic_id'], 'name' => (string)$expense['clinic_name']];
        unset($expense['clinic_id'], $expense['clinic_name']);
    }
    unset($expense);

    $incomeQuery = $db->prepare(
        'SELECT id, source, description, amount, received_at
         FROM other_income_entries
         WHERE tenant_id = ? AND received_at >= ? AND received_at < ?
         ORDER BY received_at DESC, created_at DESC'
    );
    $incomeQuery->execute([$tenantId, $rangeStart, $rangeEnd]);
    $otherIncome = $incomeQuery->fetchAll();
    foreach ($otherIncome as &$income) {
        $income['received_at'] = pc_iso((string)$income['received_at']);
    }
    unset($income);

    $doctorQuery = $db->prepare(
        'SELECT a.doctor_user_id, COALESCE(p.full_name, \'Unassigned\') AS doctor_name,
                a.specialty, COUNT(*) AS appointment_count,
                SUM(a.status = \'completed\') AS completed_count,
                SUM(a.status = \'cancelled\') AS cancelled_count
         FROM appointments a
         LEFT JOIN tenant_memberships m
           ON m.tenant_id = a.tenant_id AND m.user_id = a.doctor_user_id
         LEFT JOIN profiles p ON p.user_id = m.user_id
         WHERE a.tenant_id = ? AND a.appointment_at >= ? AND a.appointment_at < ?
         GROUP BY a.doctor_user_id, p.full_name, a.specialty
         ORDER BY appointment_count DESC, doctor_name'
    );
    $doctorQuery->execute([$tenantId, $rangeStart, $rangeEnd]);
    $byDoctor = $doctorQuery->fetchAll();
    $serviceQuery = $db->prepare(
        'SELECT a.service_type, a.specialty, COUNT(*) AS appointment_count,
                SUM(a.status = \'completed\') AS completed_count,
                SUM(a.status = \'cancelled\') AS cancelled_count
         FROM appointments a
         WHERE a.tenant_id = ? AND a.appointment_at >= ? AND a.appointment_at < ?
         GROUP BY a.service_type, a.specialty
         ORDER BY appointment_count DESC, a.service_type'
    );
    $serviceQuery->execute([$tenantId, $rangeStart, $rangeEnd]);
    $byService = $serviceQuery->fetchAll();

    pc_mt_audit(
        $db,
        $user,
        $tenant,
        'report.viewed',
        'clinic_report',
        null,
        ['start_date', 'end_date'],
        $config,
    );
    pc_json([
        'entries' => $entries,
        'expenses' => $expenses,
        'other_income' => $otherIncome,
        'appointment_reports' => [
            'by_doctor' => $byDoctor,
            'by_service' => $byService,
        ],
    ]);
}

function pc_mt_module_list(PDO $db, array $tenant, string $module, array $filters = []): array
{
    $tenantId = $tenant['id'];
    $dateColumns = [
        'patients' => 'p.created_at',
        'appointments' => 'a.appointment_at',
        'visits' => 'r.visited_at',
        'revenue' => 'r.created_at',
        'prescriptions' => 'rx.prescribed_at',
        'expenses' => 'e.spent_at',
        'seminars' => 's.seminar_at',
    ];
    $dateColumn = $dateColumns[$module] ?? null;
    if ($dateColumn === null) {
        throw new ApiError('Choose a supported clinic module.', 404);
    }
    $dateRangeSql = '';
    $dateRangeParams = [];
    $fromDate = trim((string)($filters['from'] ?? ''));
    $toDate = trim((string)($filters['to'] ?? ''));
    $timezone = new DateTimeZone('Asia/Kolkata');
    $from = null;
    $to = null;
    if ($fromDate !== '') {
        $from = DateTimeImmutable::createFromFormat('!Y-m-d', $fromDate, $timezone);
        $fromErrors = DateTimeImmutable::getLastErrors();
        if (
            $from === false || $from->format('Y-m-d') !== $fromDate
            || ($fromErrors !== false && ($fromErrors['warning_count'] > 0 || $fromErrors['error_count'] > 0))
        ) {
            throw new ApiError('Choose a valid date range.');
        }
    }
    if ($toDate !== '') {
        $to = DateTimeImmutable::createFromFormat('!Y-m-d', $toDate, $timezone);
        $toErrors = DateTimeImmutable::getLastErrors();
        if (
            $to === false || $to->format('Y-m-d') !== $toDate
            || ($toErrors !== false && ($toErrors['warning_count'] > 0 || $toErrors['error_count'] > 0))
        ) {
            throw new ApiError('Choose a valid date range.');
        }
    }
    if ($from !== null && $to !== null && $fromDate > $toDate) {
        throw new ApiError('Choose a valid date range.');
    }
    if ($from !== null) {
        $dateRangeSql .= " AND {$dateColumn} >= ?";
        $dateRangeParams[] = $from->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    }
    if ($to !== null) {
        $dateRangeSql .= " AND {$dateColumn} < ?";
        $dateRangeParams[] = $to->modify('+1 day')->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    }
    $clinicAliases = [
        'patients' => 'p',
        'appointments' => 'a',
        'visits' => 'r',
        'revenue' => 'r',
        'prescriptions' => 'rx',
        'expenses' => 'e',
    ];
    $clinicFilterSql = '';
    $clinicFilterParams = [];
    $clinicId = trim((string)($filters['clinic_id'] ?? ''));
    if ($clinicId !== '') {
        $clinicAlias = $clinicAliases[$module] ?? null;
        if ($clinicAlias === null) {
            throw new ApiError('A clinic filter is not available for this module.');
        }
        $clinicId = (string)pc_mt_clinic($db, $tenantId, $clinicId)['id'];
        $clinicFilterSql = " AND {$clinicAlias}.clinic_id = ?";
        $clinicFilterParams[] = $clinicId;
    }
    $baseFilterSql = $dateRangeSql . $clinicFilterSql;
    $baseFilterParams = [...$dateRangeParams, ...$clinicFilterParams];

    switch ($module) {
        case 'patients':
            $search = trim((string)($filters['q'] ?? ''));
            if (mb_strlen($search) > 100) {
                throw new ApiError('Patient search must be no more than 100 characters.');
            }
            $searchSql = '';
            $params = [$tenantId, ...$baseFilterParams];
            if ($search !== '') {
                $like = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $search) . '%';
                $digits = preg_replace('/\D+/', '', $search) ?? '';
                $searchSql = ' AND (p.full_name LIKE ? OR p.patient_code LIKE ? OR p.phone LIKE ? OR CAST(p.id AS CHAR) LIKE ?)';
                array_push($params, $like, $like, $like, '%' . ($digits !== '' ? $digits : $search) . '%');
            }
            $query = $db->prepare(
                'SELECT p.id, p.patient_code, p.full_name, p.phone, p.email, p.date_of_birth,
                        p.age_years, p.clinic_id, p.created_at, c.name AS clinic_name
                 FROM patients p
                 LEFT JOIN clinics c ON c.id = p.clinic_id AND c.tenant_id = p.tenant_id
                 WHERE p.tenant_id = ?' . $baseFilterSql . $searchSql . '
                 ORDER BY p.created_at DESC, p.id DESC LIMIT 500'
            );
            $query->execute($params);
            return ['patients' => $query->fetchAll()];
        case 'appointments':
            $upcomingSql = ($filters['upcoming'] ?? '') === '1'
                ? ' AND a.appointment_at >= UTC_TIMESTAMP()'
                : '';
            $direction = ($filters['ascending'] ?? '') === '1' ? 'ASC' : 'DESC';
            $query = $db->prepare(
                'SELECT a.id, a.patient_id, a.clinic_id, a.appointment_at, a.service_type, a.status,
                       a.specialty, a.doctor_user_id, d.full_name AS doctor_name,
                       p.full_name AS patient_name, p.patient_code, c.name AS clinic_name
                 FROM appointments a
                 JOIN patients p ON p.id = a.patient_id AND p.tenant_id = a.tenant_id
                 JOIN clinics c ON c.id = a.clinic_id AND c.tenant_id = a.tenant_id
                 LEFT JOIN tenant_memberships m
                  ON m.tenant_id = a.tenant_id AND m.user_id = a.doctor_user_id
                 LEFT JOIN profiles d ON d.user_id = m.user_id
                 WHERE a.tenant_id = ?' . $baseFilterSql . $upcomingSql . "
                 ORDER BY a.appointment_at {$direction} LIMIT 500"
            );
            $query->execute([$tenantId, ...$baseFilterParams]);
            $appointments = $query->fetchAll();
            foreach ($appointments as &$appointment) {
                $appointment['appointment_at'] = pc_iso((string)$appointment['appointment_at']);
            }
            unset($appointment);
            return ['appointments' => $appointments];
        case 'visits':
            $query = $db->prepare(
                'SELECT r.id, r.patient_id, r.clinic_id, r.visited_at, r.chief_complaint,
                       r.history, r.diagnosis, r.treatment_plan, r.clinical_notes,
                       r.height_cm, r.weight_kg, re.invoice_number, re.amount, re.gross_amount,
                       re.discount_amount, re.amount_paid, re.balance_amount, re.payment_status,
                        p.full_name AS patient_name, p.patient_code, c.name AS clinic_name
                 FROM patient_records r
                 JOIN patients p ON p.id = r.patient_id AND p.tenant_id = r.tenant_id
                 JOIN clinics c ON c.id = r.clinic_id AND c.tenant_id = r.tenant_id
                 LEFT JOIN revenue_entries re ON re.record_id = r.id AND re.tenant_id = r.tenant_id
                 WHERE r.tenant_id = ?' . $baseFilterSql . '
                 ORDER BY r.visited_at DESC LIMIT 500'
            );
            $query->execute([$tenantId, ...$baseFilterParams]);
            return ['visits' => $query->fetchAll()];
        case 'revenue':
            $paymentStatus = trim((string)($filters['payment_status'] ?? ''));
            if ($paymentStatus !== '' && !in_array($paymentStatus, ['pending', 'paid'], true)) {
                throw new ApiError('Choose a valid revenue status filter.');
            }
            $statusSql = $paymentStatus === '' ? '' : ' AND r.payment_status = ?';
            $revenueParams = [$tenantId, ...$baseFilterParams];
            if ($paymentStatus !== '') $revenueParams[] = $paymentStatus;
            $query = $db->prepare(
                'SELECT r.id, r.invoice_number, r.clinic_id, r.patient_id, r.description, r.amount,
                        r.gross_amount, r.discount_amount, r.amount_paid, r.balance_amount,
                        r.payment_status, r.payment_mode, r.paid_at, r.created_at,
                        p.full_name AS patient_name, p.patient_code, p.phone AS patient_phone,
                        r.payment_remarks, c.name AS clinic_name
                 FROM revenue_entries r
                 JOIN clinics c ON c.id = r.clinic_id AND c.tenant_id = r.tenant_id
                 LEFT JOIN patients p ON p.id = r.patient_id AND p.tenant_id = r.tenant_id
                 WHERE r.tenant_id = ?' . $baseFilterSql . $statusSql . '
                 ORDER BY r.created_at DESC LIMIT 500'
            );
            $query->execute($revenueParams);
            $summarySql = 'SELECT COUNT(*) AS bill_count,
                                  COALESCE(SUM(amount), 0) AS billed_total,
                                  COALESCE(SUM(amount_paid), 0) AS collected_total,
                                  COALESCE(SUM(balance_amount), 0) AS pending_balance,
                                  COALESCE(SUM(CASE WHEN balance_amount > 0 THEN 1 ELSE 0 END), 0) AS pending_cases
                           FROM revenue_entries r WHERE r.tenant_id = ?' . $baseFilterSql . $statusSql;
            $summaryQuery = $db->prepare($summarySql);
            $summaryQuery->execute($revenueParams);
            return ['revenue' => $query->fetchAll(), 'financial_summary' => $summaryQuery->fetch()];
        case 'prescriptions':
            $query = $db->prepare(
                'SELECT rx.id, rx.clinic_id, rx.patient_id, rx.visit_id, rx.prescribed_by,
                        rx.prescribed_at, rx.diagnosis, p.full_name AS patient_name,
                        p.patient_code, d.full_name AS prescriber_name, c.name AS clinic_name
                 FROM prescriptions rx
                 JOIN patients p ON p.id = rx.patient_id AND p.tenant_id = rx.tenant_id
                 JOIN clinics c ON c.id = rx.clinic_id AND c.tenant_id = rx.tenant_id
                 JOIN profiles d ON d.user_id = rx.prescribed_by
                 WHERE rx.tenant_id = ?' . $baseFilterSql . '
                 ORDER BY rx.prescribed_at DESC LIMIT 500'
            );
            $query->execute([$tenantId, ...$baseFilterParams]);
            return ['prescriptions' => $query->fetchAll()];
        case 'expenses':
            $query = $db->prepare(
                'SELECT e.id, e.clinic_id, e.category, e.description, e.amount, e.spent_at,
                        c.name AS clinic_name
                 FROM expenses e LEFT JOIN clinics c ON c.id = e.clinic_id AND c.tenant_id = e.tenant_id
                 WHERE e.tenant_id = ?' . $baseFilterSql . '
                 ORDER BY e.spent_at DESC LIMIT 500'
            );
            $query->execute([$tenantId, ...$baseFilterParams]);
            $summaryQuery = $db->prepare(
                'SELECT COALESCE(SUM(amount), 0) AS expenses_total, COUNT(*) AS entry_count
                 FROM expenses e WHERE e.tenant_id = ?' . $baseFilterSql
            );
            $summaryQuery->execute([$tenantId, ...$baseFilterParams]);
            return ['expenses' => $query->fetchAll(), 'financial_summary' => $summaryQuery->fetch()];
        case 'seminars':
            $query = $db->prepare(
                'SELECT s.id, s.title, s.seminar_at, s.slots,
                        (SELECT COUNT(*) FROM seminar_registrations r
                         WHERE r.seminar_id = s.id AND r.tenant_id = s.tenant_id) AS registration_count
                 FROM seminars s WHERE s.tenant_id = ?' . $baseFilterSql . '
                 ORDER BY s.seminar_at DESC LIMIT 500'
            );
            $query->execute([$tenantId, ...$baseFilterParams]);
            return ['seminars' => $query->fetchAll()];
    }
    throw new ApiError('Choose a supported clinic module.', 404);
}

function pc_mt_module_read_one(PDO $db, array $tenant, string $module, string $id): array
{
    $table = pc_mt_module_map()[$module]['table'];
    $query = $db->prepare("SELECT * FROM {$table} WHERE id = ? AND tenant_id = ? LIMIT 1");
    $query->execute([$id, $tenant['id']]);
    $row = $query->fetch();
    if (!$row) {
        throw new ApiError('The selected entry was not found in this clinic.', 404);
    }
    return $row;
}

function pc_mt_update_module(
    PDO $db,
    array $user,
    array $tenant,
    array $config,
    string $module,
    string $id,
    array $body,
): never {
    $current = pc_mt_module_read_one($db, $tenant, $module, $id);
    $resource = pc_mt_module_map()[$module]['resource'];
    $fields = [];
    $values = [];
    $allow = match ($module) {
        'patients' => ['full_name', 'phone', 'email', 'date_of_birth', 'age_years', 'clinic_id'],
        'appointments' => ['appointment_at', 'service_type', 'status'],
        'visits' => ['visited_at', 'chief_complaint', 'history', 'diagnosis', 'treatment_plan', 'clinical_notes'],
        'revenue' => ['gross_amount', 'discount_amount', 'amount_paid', 'payment_mode', 'paid_at', 'description', 'payment_remarks'],
        'expenses' => ['clinic_id', 'category', 'description', 'amount', 'spent_at'],
        'seminars' => ['title', 'seminar_at', 'slots'],
    };
    foreach ($allow as $field) {
        if (array_key_exists($field, $body)) {
            $fields[$field] = $body[$field];
        }
    }
    if ($fields === []) {
        throw new ApiError('Provide at least one supported field to update.');
    }

    $idParam = $id;
    switch ($module) {
        case 'patients':
            $values = [];
            foreach ($fields as $field => $value) {
                if ($field === 'full_name') $values[$field] = pc_mt_string([$field => $value], $field, 120);
                elseif ($field === 'phone') $values[$field] = pc_mt_string([$field => $value], $field, 32, false);
                elseif ($field === 'email') {
                    $email = pc_mt_string([$field => $value], $field, 254, false);
                    if ($email !== null && filter_var($email, FILTER_VALIDATE_EMAIL) === false) throw new ApiError('Enter a valid email address.');
                    $values[$field] = $email;
                } elseif ($field === 'date_of_birth') {
                    $values[$field] = pc_mt_date([$field => $value], $field);
                } elseif ($field === 'age_years') {
                    $validatedAge = $value === null ? null : filter_var($value, FILTER_VALIDATE_INT);
                    if ($value !== null && ($validatedAge === false || (int)$value < 0 || (int)$value > 130)) throw new ApiError('Enter a valid patient age.');
                    $values[$field] = $value === null ? null : (int)$value;
                } elseif ($field === 'clinic_id') {
                    $clinicId = pc_mt_string([$field => $value], $field, 36, false);
                    if ($clinicId !== null) {
                        $clinicId = (string)pc_mt_clinic($db, $tenant['id'], $clinicId)['id'];
                    }
                    $values[$field] = $clinicId;
                }
            }
            break;
        case 'appointments':
            if (isset($fields['appointment_at'])) $values['appointment_at'] = pc_mt_datetime(['appointment_at' => $fields['appointment_at']], 'appointment_at');
            if (isset($fields['service_type'])) {
                if (!in_array($fields['service_type'], ['OPD', 'ENDOSCOPY', 'MINOR_S1', 'MAJOR_S2'], true)) throw new ApiError('Choose a valid appointment service.');
                $values['service_type'] = $fields['service_type'];
            }
            if (isset($fields['status'])) {
                if (!in_array($fields['status'], ['confirmed', 'completed', 'cancelled', 'no_show'], true)) throw new ApiError('Choose a valid appointment status.');
                $values['status'] = $fields['status'];
            }
            break;
        case 'visits':
            if (isset($fields['visited_at'])) $values['visited_at'] = pc_mt_datetime(['visited_at' => $fields['visited_at']], 'visited_at');
            foreach (['chief_complaint', 'history', 'diagnosis', 'treatment_plan', 'clinical_notes'] as $field) {
                if (array_key_exists($field, $fields)) $values[$field] = pc_mt_string([$field => $fields[$field]], $field, 10000, false) ?? '';
            }
            break;
        case 'expenses':
            foreach (['category' => 80, 'description' => 255] as $field => $max) {
                if (isset($fields[$field])) $values[$field] = pc_mt_string([$field => $fields[$field]], $field, $max);
            }
            if (isset($fields['spent_at'])) $values['spent_at'] = pc_mt_datetime(['spent_at' => $fields['spent_at']], 'spent_at');
            if (isset($fields['amount'])) {
                if (!is_numeric($fields['amount']) || (float)$fields['amount'] <= 0 || (float)$fields['amount'] > 9999999999.99) throw new ApiError('Enter a valid positive expense amount.');
                $values['amount'] = round((float)$fields['amount'], 2);
            }
            if (array_key_exists('clinic_id', $fields)) {
                $clinicId = pc_mt_string(['clinic_id' => $fields['clinic_id']], 'clinic_id', 36, false);
                if ($clinicId !== null) {
                    $clinicId = (string)pc_mt_clinic($db, $tenant['id'], $clinicId)['id'];
                }
                $values['clinic_id'] = $clinicId;
            }
            break;
        case 'seminars':
            if (isset($fields['title'])) $values['title'] = pc_mt_string(['title' => $fields['title']], 'title', 160);
            if (isset($fields['seminar_at'])) $values['seminar_at'] = pc_mt_datetime(['seminar_at' => $fields['seminar_at']], 'seminar_at');
            if (isset($fields['slots'])) {
                if (!filter_var($fields['slots'], FILTER_VALIDATE_INT) || (int)$fields['slots'] < 1 || (int)$fields['slots'] > 10000) throw new ApiError('Enter a valid seminar capacity.');
                $values['slots'] = (int)$fields['slots'];
            }
            break;
        case 'revenue':
            $gross = array_key_exists('gross_amount', $fields) ? $fields['gross_amount'] : (float)$current['gross_amount'];
            $discount = array_key_exists('discount_amount', $fields) ? $fields['discount_amount'] : (float)$current['discount_amount'];
            $paid = array_key_exists('amount_paid', $fields) ? $fields['amount_paid'] : (float)$current['amount_paid'];
            foreach ([$gross, $discount, $paid] as $number) {
                if (!is_numeric($number) || !is_finite((float)$number) || (float)$number < 0 || (float)$number > 9999999999.99) throw new ApiError('Enter valid bill amounts.');
            }
            $gross = round((float)$gross, 2); $discount = round((float)$discount, 2); $paid = round((float)$paid, 2);
            if ($discount > $gross || $paid > $gross - $discount) throw new ApiError('Discount or amount paid exceeds the bill total.');
            $mode = $fields['payment_mode'] ?? $current['payment_mode'];
            if ($paid > 0 && !in_array($mode, ['cash', 'online'], true)) throw new ApiError('Choose cash or online as payment mode.');
            $amount = round($gross - $discount, 2);
            $values = [
                'gross_amount' => $gross, 'discount_amount' => $discount, 'amount_paid' => $paid,
                'amount' => $amount, 'balance_amount' => round($amount - $paid, 2),
                'payment_status' => ($amount > 0 && $amount === $paid) ? 'paid' : 'pending',
                'payment_mode' => $paid > 0 ? $mode : null,
                'paid_at' => $paid > 0
                    ? (array_key_exists('paid_at', $fields)
                        ? pc_mt_datetime(['paid_at' => $fields['paid_at']], 'paid_at')
                        : ($current['paid_at'] ?? gmdate('Y-m-d H:i:s')))
                    : null,
                'doctor_share' => round($paid * (float)$current['doctor_percentage'] / 100, 2),
            ];
            if (isset($fields['description'])) $values['description'] = pc_mt_string(['description' => $fields['description']], 'description', 255);
            if (array_key_exists('payment_remarks', $fields)) $values['payment_remarks'] = pc_mt_string(['payment_remarks' => $fields['payment_remarks']], 'payment_remarks', 500, false);
            break;
    }
    if ($values === []) {
        throw new ApiError('No valid fields were provided for this update.');
    }
    $set = implode(', ', array_map(static fn(string $field): string => "`{$field}` = ?", array_keys($values)));
    $params = array_values($values);
    $params[] = $idParam;
    $params[] = $tenant['id'];
    $table = pc_mt_module_map()[$module]['table'];
    pc_mt_audited_mutation(
        $db, $user, $tenant, $config, "{$resource}.updated", $resource, $id, array_keys($fields),
        static function () use ($db, $table, $set, $params, $id, $module, $values, $tenant): void {
            if ($module === 'appointments') {
                $appointmentLock = $db->prepare(
                    'SELECT clinic_id, appointment_at, status FROM appointments
                     WHERE id = ? AND tenant_id = ? FOR UPDATE'
                );
                $appointmentLock->execute([$id, $tenant['id']]);
                $lockedAppointment = $appointmentLock->fetch();
                if (!$lockedAppointment) {
                    throw new ApiError('The selected appointment was not found in this clinic.', 404);
                }
                $targetStatus = (string)($values['status'] ?? $lockedAppointment['status']);
                $needsSlotValidation = array_key_exists('appointment_at', $values)
                    || ($targetStatus === 'confirmed' && $lockedAppointment['status'] === 'cancelled');
                if ($needsSlotValidation && $targetStatus !== 'cancelled') {
                    $appointmentAt = (string)($values['appointment_at'] ?? $lockedAppointment['appointment_at']);
                    $appointmentUtc = new DateTimeImmutable($appointmentAt, new DateTimeZone('UTC'));
                    if ($appointmentUtc <= new DateTimeImmutable('now', new DateTimeZone('UTC'))) {
                        throw new ApiError('Appointments must be scheduled for a future time.');
                    }
                    pc_mt_validate_appointment_slot(
                        $db,
                        (string)$tenant['id'],
                        (string)$lockedAppointment['clinic_id'],
                        $appointmentAt,
                        $id,
                    );
                }
            }
            $update = $db->prepare("UPDATE {$table} SET {$set} WHERE id = ? AND tenant_id = ?");
            $update->execute($params);
            if ($update->rowCount() === 0) {
                $exists = $db->prepare("SELECT 1 FROM {$table} WHERE id = ? AND tenant_id = ?");
                $exists->execute([$id, $params[count($params) - 1]]);
                if (!$exists->fetchColumn()) throw new ApiError('The selected entry was not found in this clinic.', 404);
            }
        },
    );
    pc_json(['ok' => true]);
}

function pc_mt_module_route(PDO $db, array $config, string $action, string $method): bool
{
    if ($action === 'mt-case-types' && $method === 'GET') {
        $user = pc_user($db);
        pc_mt_require_permission($db, $user, 'visits.create');
        $rows = $db->query(
            'SELECT id, category, name FROM case_types WHERE is_active = 1
             ORDER BY FIELD(category, \'consultation\', \'procedures\', \'surgeries\'), id'
        )->fetchAll();
        pc_json(['case_types' => $rows]);
    }

    if ($action === 'mt-patient-history' && $method === 'GET') {
        $user = pc_user($db);
        $tenant = pc_mt_require_permission($db, $user, 'patients.view');
        pc_mt_require_permission($db, $user, 'visits.view');
        $patientId = trim((string)($_GET['id'] ?? ''));
        if ($patientId === '') {
            throw new ApiError('Choose a patient record.');
        }
        $patientQuery = $db->prepare(
            'SELECT p.id, p.patient_code, p.full_name, p.phone, p.email, p.date_of_birth,
                    p.age_years, p.relationship, p.height_cm, p.weight_kg, p.created_at,
                    c.name AS clinic_name, c.slug AS clinic_slug
             FROM patients p
             LEFT JOIN clinics c ON c.id = p.clinic_id AND c.tenant_id = p.tenant_id
             WHERE p.id = ? AND p.tenant_id = ?'
        );
        $patientQuery->execute([$patientId, $tenant['id']]);
        $patient = $patientQuery->fetch();
        if (!$patient) {
            throw new ApiError('Patient record not found in this clinic.', 404);
        }
        $clinicFilter = trim((string)($_GET['clinic'] ?? ''));
        $recordsSql =
            'SELECT r.id, r.visited_at, r.chief_complaint, r.height_cm, r.weight_kg, r.history,
                    r.diagnosis, r.treatment_plan, r.clinical_notes, c.name AS clinic_name,
                    c.slug AS clinic_slug, re.gross_amount, re.discount_amount, re.amount_paid,
                    re.balance_amount, re.paid_at, re.doctor_percentage, re.doctor_share,
                    re.payment_status, re.payment_mode, ct.category AS case_category, ct.name AS case_type
             FROM patient_records r
             JOIN clinics c ON c.id = r.clinic_id AND c.tenant_id = r.tenant_id
             LEFT JOIN revenue_entries re ON re.record_id = r.id AND re.tenant_id = r.tenant_id
             LEFT JOIN case_types ct ON ct.id = r.case_type_id
             WHERE r.patient_id = ? AND r.tenant_id = ?';
        $recordsParams = [$patientId, $tenant['id']];
        if ($clinicFilter !== '') {
            $clinic = pc_mt_clinic($db, $tenant['id'], $clinicFilter);
            $recordsSql .= ' AND r.clinic_id = ?';
            $recordsParams[] = $clinic['id'];
        }
        $recordsQuery = $db->prepare($recordsSql . ' ORDER BY r.visited_at DESC');
        $recordsQuery->execute($recordsParams);
        $records = pc_iso_rows($recordsQuery->fetchAll(), ['visited_at', 'paid_at']);
        $filesQuery = $db->prepare(
            'SELECT id, record_id, object_path, file_name, mime_type
             FROM record_attachments
             WHERE tenant_id = ? AND patient_id = ?
             ORDER BY created_at ASC'
        );
        $filesQuery->execute([$tenant['id'], $patientId]);
        $filesByRecord = [];
        foreach ($filesQuery->fetchAll() as $file) {
            $file['url'] = pc_sign_url($file['id'], time() + 300, $config);
            $filesByRecord[(string)$file['record_id']][] = $file;
        }
        foreach ($records as &$record) {
            $record['clinics'] = ['name' => $record['clinic_name'], 'slug' => $record['clinic_slug']];
            unset($record['clinic_name'], $record['clinic_slug']);
            $record['attachments'] = $filesByRecord[(string)$record['id']] ?? [];
        }
        unset($record);
        $patient['created_at'] = pc_iso($patient['created_at']);
        pc_mt_audit($db, $user, $tenant, 'patient.history_viewed', 'patient', (string)$patientId, [], $config);
        pc_json(['patient' => $patient, 'records' => $records]);
    }

    if ($action === 'mt-invoice' && $method === 'GET') {
        $user = pc_user($db);
        $tenant = pc_mt_require_permission($db, $user, 'revenue.view');
        $id = trim((string)($_GET['id'] ?? ''));
        if ($id === '' || mb_strlen($id) > 36) {
            throw new ApiError('Choose a valid bill identifier.');
        }
        $query = $db->prepare(
            'SELECT r.id, r.invoice_number, r.amount, r.gross_amount, r.discount_amount,
                    r.amount_paid, r.balance_amount, r.doctor_percentage, r.doctor_share,
                    r.description, r.payment_status, r.payment_mode, r.paid_at, r.payment_remarks,
                    r.created_at, pr.visited_at, p.full_name AS patient_name,
                    p.patient_code, p.phone AS patient_phone, c.name AS clinic_name,
                    c.address AS clinic_address, c.phone AS clinic_phone
             FROM revenue_entries r
             JOIN clinics c ON c.id = r.clinic_id AND c.tenant_id = r.tenant_id
             LEFT JOIN patients p ON p.id = r.patient_id AND p.tenant_id = r.tenant_id
             LEFT JOIN patient_records pr ON pr.id = r.record_id AND pr.tenant_id = r.tenant_id
             WHERE r.tenant_id = ? AND (r.id = ? OR r.record_id = ?)
             ORDER BY (r.record_id = ?) DESC
             LIMIT 1'
        );
        $query->execute([$tenant['id'], $id, $id, $id]);
        $invoice = $query->fetch();
        if (!$invoice) {
            throw new ApiError('No bill is available for this visit in this clinic.', 404);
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
        unset(
            $invoice['patient_name'], $invoice['patient_code'], $invoice['patient_phone'],
            $invoice['clinic_name'], $invoice['clinic_address'], $invoice['clinic_phone'],
        );
        pc_json(['invoice' => $invoice]);
    }

    if ($action === 'mt-record-attachment' && $method === 'POST') {
        $user = pc_user($db);
        $tenant = pc_mt_require_permission($db, $user, 'visits.create');
        $recordId = trim((string)($_GET['id'] ?? ''));
        if ($recordId === '') {
            throw new ApiError('Choose a visit for this attachment.');
        }
        pc_upload_attachment($db, $user, $recordId, $config, $tenant);
    }

    if ($action === 'mt-appointment-blocks') {
        $user = pc_user($db);
        $tenant = pc_mt_context($db, $user);
        pc_mt_require_permission($db, $user, $method === 'GET' ? 'appointments.view' : 'appointments.update');

        if ($method === 'GET') {
            $query = $db->prepare(
                'SELECT b.id, b.clinic_id, c.name AS clinic_name, b.starts_at, b.ends_at, b.reason
                 FROM appointment_blocks b
                 LEFT JOIN clinics c ON c.id = b.clinic_id AND c.tenant_id = b.tenant_id
                 WHERE b.tenant_id = ? AND b.ends_at > UTC_TIMESTAMP()
                 ORDER BY b.starts_at ASC LIMIT 100'
            );
            $query->execute([$tenant['id']]);
            $blocks = $query->fetchAll();
            foreach ($blocks as &$block) {
                $block['starts_at'] = pc_iso((string)$block['starts_at']);
                $block['ends_at'] = pc_iso((string)$block['ends_at']);
            }
            unset($block);
            pc_json(['blocks' => $blocks]);
        }

        if ($method === 'POST') {
            $body = pc_body();
            $startValue = pc_mt_string($body, 'starts_at', 40);
            $endValue = pc_mt_string($body, 'ends_at', 40);
            $isoDateTimePattern = '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/';
            if (
                !preg_match($isoDateTimePattern, (string)$startValue)
                || !preg_match($isoDateTimePattern, (string)$endValue)
            ) {
                throw new ApiError('Choose valid appointment block start and end times.');
            }
            try {
                $start = new DateTimeImmutable((string)$startValue);
                $startErrors = DateTimeImmutable::getLastErrors();
                $end = new DateTimeImmutable((string)$endValue);
                $endErrors = DateTimeImmutable::getLastErrors();
            } catch (Throwable) {
                throw new ApiError('Choose valid appointment block start and end times.');
            }
            if (
                ($startErrors !== false && ($startErrors['warning_count'] > 0 || $startErrors['error_count'] > 0))
                || ($endErrors !== false && ($endErrors['warning_count'] > 0 || $endErrors['error_count'] > 0))
            ) {
                throw new ApiError('Choose valid appointment block start and end times.');
            }
            $startUtc = $start->setTimezone(new DateTimeZone('UTC'));
            $endUtc = $end->setTimezone(new DateTimeZone('UTC'));
            if ($endUtc <= $startUtc || $startUtc <= new DateTimeImmutable('now', new DateTimeZone('UTC'))) {
                throw new ApiError('Choose a future block with an end time after its start.');
            }

            $clinicId = null;
            $clinicSlug = trim((string)($body['clinic_slug'] ?? ''));
            if ($clinicSlug !== '') {
                $clinicId = (string)pc_mt_clinic($db, (string)$tenant['id'], $clinicSlug)['id'];
            }
            $reason = pc_mt_string($body, 'reason', 160, false);
            $id = pc_uuid();
            pc_mt_audited_mutation(
                $db,
                $user,
                $tenant,
                $config,
                'appointment_block.created',
                'appointment_block',
                $id,
                ['clinic_id', 'starts_at', 'ends_at', 'reason'],
                static function () use ($db, $tenant, $user, $clinicId, $startUtc, $endUtc, $reason, &$id): void {
                    $db->prepare(
                        'INSERT INTO appointment_blocks
                         (id, tenant_id, clinic_id, starts_at, ends_at, reason, created_by)
                         VALUES (?, ?, ?, ?, ?, ?, ?)'
                    )->execute([
                        $id,
                        $tenant['id'],
                        $clinicId,
                        $startUtc->format('Y-m-d H:i:s'),
                        $endUtc->format('Y-m-d H:i:s'),
                        $reason,
                        $user['user_id'],
                    ]);
                },
            );
            pc_json(['ok' => true, 'id' => $id], 201);
        }

        if ($method === 'DELETE') {
            $id = trim((string)($_GET['id'] ?? ''));
            if ($id === '') {
                throw new ApiError('Choose an appointment block to remove.');
            }
            $find = $db->prepare('SELECT id FROM appointment_blocks WHERE id = ? AND tenant_id = ?');
            $find->execute([$id, $tenant['id']]);
            if (!$find->fetchColumn()) {
                throw new ApiError('This appointment block could not be found in this clinic.', 404);
            }
            pc_mt_audited_mutation(
                $db,
                $user,
                $tenant,
                $config,
                'appointment_block.deleted',
                'appointment_block',
                $id,
                ['deleted'],
                static function () use ($db, $id, $tenant): void {
                    $delete = $db->prepare('DELETE FROM appointment_blocks WHERE id = ? AND tenant_id = ?');
                    $delete->execute([$id, $tenant['id']]);
                    if ($delete->rowCount() !== 1) {
                        throw new ApiError('This appointment block could not be found in this clinic.', 404);
                    }
                },
            );
            pc_json(['ok' => true]);
        }

        throw new ApiError('Appointment block method not supported.', 405);
    }

    if ($action === 'mt-appointment-doctors' && $method === 'GET') {
        $user = pc_user($db);
        $tenant = pc_mt_require_permission($db, $user, 'appointments.view');
        $query = $db->prepare(
            'SELECT m.user_id, p.full_name, m.clinical_specialty
             FROM tenant_memberships m
             JOIN profiles p ON p.user_id = m.user_id
             WHERE m.tenant_id = ? AND m.role = \'doctor\' AND m.is_active = 1
               AND m.clinical_specialty IS NOT NULL
             ORDER BY p.full_name, m.user_id'
        );
        $query->execute([$tenant['id']]);
        pc_json(['doctors' => $query->fetchAll()]);
    }

    if ($action === 'mt-clinics' && $method === 'GET') {
        $user = pc_user($db);
        $tenant = pc_mt_require_permission($db, $user, 'clinics.view');
        $query = $db->prepare(
            'SELECT id, slug, name, address, phone, default_fee
             FROM clinics WHERE tenant_id = ? AND is_active = 1 ORDER BY name'
        );
        $query->execute([$tenant['id']]);
        pc_json(['clinics' => $query->fetchAll()]);
    }

    if ($action === 'mt-dashboard' && $method === 'GET') {
        $user = pc_user($db);
        $tenant = pc_mt_context($db, $user);
        $modules = pc_mt_module_map();
        $roleDefaults = pc_mt_role_permissions((string)$tenant['role']);
        $permissionOverrides = [];
        if (!in_array($tenant['role'], ['owner', 'admin'], true)) {
            $query = $db->prepare(
                'SELECT permission_code, is_allowed FROM tenant_member_permissions
                 WHERE tenant_id = ? AND user_id = ?'
            );
            $query->execute([$tenant['id'], $user['user_id']]);
            foreach ($query->fetchAll() as $override) {
                $permissionOverrides[(string)$override['permission_code']] = (bool)$override['is_allowed'];
            }
        }
        $effectivePermissions = [];
        foreach (pc_mt_permissions() as $permission) {
            $effectivePermissions[$permission] = $permissionOverrides[$permission]
                ?? in_array($permission, $roleDefaults, true);
        }
        $counts = [];
        $localNow = new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata'));
        $utcZone = new DateTimeZone('UTC');
        $todayStartUtc = $localNow->setTime(0, 0)->setTimezone($utcZone)->format('Y-m-d H:i:s');
        $tomorrowStartUtc = $localNow->modify('+1 day')->setTime(0, 0)->setTimezone($utcZone)->format('Y-m-d H:i:s');
        $monthStartUtc = $localNow->modify('first day of this month')->setTime(0, 0)->setTimezone($utcZone)->format('Y-m-d H:i:s');
        $nextMonthStartUtc = $localNow->modify('first day of next month')->setTime(0, 0)->setTimezone($utcZone)->format('Y-m-d H:i:s');
        $nowUtc = $localNow->setTimezone($utcZone)->format('Y-m-d H:i:s');
        $overview = [
            'appointmentsToday' => null,
            'pendingCaseCount' => null,
            'upcomingSeminars' => null,
            'revenueThisMonth' => null,
            'expensesThisMonth' => null,
        ];
        $upcomingAppointments = null;
        $financialTotals = [
            'revenueCollected' => null,
            'billedTotal' => null,
            'pendingBalance' => null,
            'pendingCases' => null,
            'expensesTotal' => null,
        ];
        $permissions = [];
        $sharedPermissions = [
            'clinics.view' => $effectivePermissions['clinics.view'],
            'audit.view' => $effectivePermissions['audit.view'],
            'reports.view' => $effectivePermissions['reports.view'],
        ];
        foreach ($modules as $module => $configModule) {
            foreach (['view', 'create', 'update', 'delete'] as $verb) {
                $permissions[$module][$verb] = $effectivePermissions[$configModule['permission'] . '.' . $verb];
            }
            if ($module === 'prescriptions') {
                $permissions[$module]['master_manage'] = $effectivePermissions['prescriptions.master.manage'];
            }
            if (!$permissions[$module]['view']) {
                $counts[$module] = null;
                continue;
            }
            $table = $configModule['table'];
            if ($module === 'revenue') {
                $query = $db->prepare(
                    'SELECT COUNT(*) AS entry_count,
                            COALESCE(SUM(amount_paid), 0) AS revenue_collected,
                            COALESCE(SUM(amount), 0) AS billed_total,
                            COALESCE(SUM(CASE WHEN payment_status = \'pending\' THEN balance_amount ELSE 0 END), 0) AS pending_balance,
                            COALESCE(SUM(CASE WHEN payment_status = \'pending\' THEN 1 ELSE 0 END), 0) AS pending_cases,
                            COALESCE(SUM(CASE WHEN paid_at >= ? AND paid_at < ? THEN amount_paid ELSE 0 END), 0) AS revenue_this_month
                     FROM revenue_entries WHERE tenant_id = ?'
                );
                $query->execute([$monthStartUtc, $nextMonthStartUtc, $tenant['id']]);
                $summary = $query->fetch();
                $counts[$module] = (int)$summary['entry_count'];
                $financialTotals['revenueCollected'] = (float)$summary['revenue_collected'];
                $financialTotals['billedTotal'] = (float)$summary['billed_total'];
                $financialTotals['pendingBalance'] = (float)$summary['pending_balance'];
                $financialTotals['pendingCases'] = (int)$summary['pending_cases'];
                $overview['pendingCaseCount'] = (int)$summary['pending_cases'];
                $overview['revenueThisMonth'] = (float)$summary['revenue_this_month'];
                continue;
            }
            if ($module === 'expenses') {
                $query = $db->prepare(
                    'SELECT COUNT(*) AS entry_count,
                            COALESCE(SUM(amount), 0) AS expenses_total,
                            COALESCE(SUM(CASE WHEN spent_at >= ? AND spent_at < ? THEN amount ELSE 0 END), 0) AS expenses_this_month
                     FROM expenses WHERE tenant_id = ?'
                );
                $query->execute([$monthStartUtc, $nextMonthStartUtc, $tenant['id']]);
                $summary = $query->fetch();
                $counts[$module] = (int)$summary['entry_count'];
                $financialTotals['expensesTotal'] = (float)$summary['expenses_total'];
                $overview['expensesThisMonth'] = (float)$summary['expenses_this_month'];
                continue;
            }
            $query = $db->prepare("SELECT COUNT(*) FROM {$table} WHERE tenant_id = ?");
            $query->execute([$tenant['id']]);
            $counts[$module] = (int)$query->fetchColumn();
            if ($module === 'appointments') {
                $todayQuery = $db->prepare(
                    "SELECT COUNT(*) FROM appointments
                     WHERE tenant_id = ? AND appointment_at >= ? AND appointment_at < ?
                       AND status NOT IN ('cancelled', 'no_show')"
                );
                $todayQuery->execute([$tenant['id'], $todayStartUtc, $tomorrowStartUtc]);
                $overview['appointmentsToday'] = (int)$todayQuery->fetchColumn();
                $appointmentsQuery = $db->prepare(
                    "SELECT a.id, a.appointment_at, a.service_type, a.status,
                            p.id AS patient_id, p.full_name AS patient_name, p.patient_code, c.name AS clinic_name
                     FROM appointments a
                     JOIN patients p ON p.id = a.patient_id AND p.tenant_id = a.tenant_id
                     JOIN clinics c ON c.id = a.clinic_id AND c.tenant_id = a.tenant_id
                     WHERE a.tenant_id = ? AND a.appointment_at >= ?
                       AND a.status NOT IN ('cancelled', 'no_show')
                     ORDER BY a.appointment_at ASC LIMIT 5"
                );
                $appointmentsQuery->execute([$tenant['id'], $nowUtc]);
                $upcomingAppointments = $appointmentsQuery->fetchAll();
            } elseif ($module === 'seminars') {
                $upcomingQuery = $db->prepare(
                    'SELECT COUNT(*) FROM seminars WHERE tenant_id = ? AND seminar_at >= ?'
                );
                $upcomingQuery->execute([$tenant['id'], $nowUtc]);
                $overview['upcomingSeminars'] = (int)$upcomingQuery->fetchColumn();
            }
        }
        pc_json([
            'tenant' => $tenant,
            'counts' => $counts,
            'overview' => $overview,
            'upcomingAppointments' => $upcomingAppointments,
            'financialTotals' => $financialTotals,
            'permissions' => $permissions,
            'sharedPermissions' => $sharedPermissions,
        ]);
    }

    if ($action !== 'mt-module') {
        return false;
    }
    $user = pc_user($db);
    $tenant = pc_mt_context($db, $user);
    $module = trim((string)($_GET['module'] ?? ''));
    $moduleConfig = pc_mt_module_map()[$module] ?? null;
    if ($moduleConfig === null) {
        throw new ApiError('Choose a supported clinic module.', 404);
    }
    $verb = match ($method) {
        'GET' => 'view',
        'POST' => 'create',
        'PATCH' => 'update',
        'DELETE' => 'delete',
        default => throw new ApiError('This method is not supported for the clinic module.', 405),
    };
    pc_mt_require_permission($db, $user, $moduleConfig['permission'] . '.' . $verb);
    if ($module === 'prescriptions' && $method !== 'GET') {
        throw new ApiError('Create prescriptions through the clinical prescription workflow.', 405);
    }

    if ($method === 'GET') {
        $id = trim((string)($_GET['id'] ?? ''));
        if ($id !== '') {
            pc_json(['item' => pc_mt_module_read_one($db, $tenant, $module, $id)]);
        }
        pc_json(pc_mt_module_list($db, $tenant, $module, $_GET));
    }

    if ($method === 'POST') {
        $body = pc_body();
        match ($module) {
            'patients' => pc_mt_create_patient($db, $user, $tenant, $config, $body),
            'appointments' => pc_mt_create_appointment($db, $user, $tenant, $config, $body),
            'visits' => pc_mt_create_visit($db, $user, $tenant, $config, $body),
            'revenue' => pc_mt_create_revenue($db, $user, $tenant, $config, $body),
            'expenses' => pc_mt_create_expense($db, $user, $tenant, $config, $body),
            'seminars' => pc_mt_create_seminar($db, $user, $tenant, $config, $body),
        };
        throw new ApiError('The clinic module could not complete this operation.', 500);
    }

    $id = trim((string)($_GET['id'] ?? ''));
    if ($id === '') {
        throw new ApiError('Choose an entry to update or delete.');
    }
    if ($method === 'PATCH') {
        pc_mt_update_module($db, $user, $tenant, $config, $module, $id, pc_body());
    }
    $resource = $moduleConfig['resource'];
    pc_mt_module_read_one($db, $tenant, $module, $id);
    pc_mt_audited_mutation(
        $db, $user, $tenant, $config, "{$resource}.deleted", $resource, $id, [],
        static function () use ($db, $moduleConfig, $id, $tenant): void {
            $delete = $db->prepare(
                'DELETE FROM ' . $moduleConfig['table'] . ' WHERE id = ? AND tenant_id = ?'
            );
            $delete->execute([$id, $tenant['id']]);
            if ($delete->rowCount() !== 1) {
                throw new ApiError('The selected entry was not found in this clinic.', 404);
            }
        },
    );
    pc_json(['ok' => true]);
}
