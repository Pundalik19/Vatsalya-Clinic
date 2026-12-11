<?php
declare(strict_types=1);

function pc_mt_module_map(): array
{
    return [
        'patients' => ['table' => 'patients', 'permission' => 'patients', 'resource' => 'patient'],
        'appointments' => ['table' => 'appointments', 'permission' => 'appointments', 'resource' => 'appointment'],
        'visits' => ['table' => 'patient_records', 'permission' => 'visits', 'resource' => 'visit'],
        'revenue' => ['table' => 'revenue_entries', 'permission' => 'revenue', 'resource' => 'revenue_entry'],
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
    $patientId = pc_mt_string($body, 'patient_id', 36);
    $clinicId = (string)pc_mt_clinic($db, $tenant['id'], (string)$clinicId)['id'];
    if (!pc_mt_patient_exists($db, $tenant['id'], (string)$patientId)) {
        throw new ApiError('The selected patient is not available in this clinic.', 404);
    }
    $appointmentAt = pc_mt_datetime($body, 'appointment_at');
    $service = (string)($body['service_type'] ?? 'OPD');
    if (!in_array($service, ['OPD', 'ENDOSCOPY', 'MINOR_S1', 'MAJOR_S2'], true)) {
        throw new ApiError('Choose a valid appointment service.');
    }
    $id = '';
    pc_mt_audited_mutation(
        $db, $user, $tenant, $config, 'appointment.created', 'appointment', $id,
        ['clinic_id', 'patient_id', 'appointment_at', 'service_type'],
        static function () use ($db, &$id, $tenant, $user, $clinicId, $patientId, $appointmentAt, $service): void {
            $insert = $db->prepare(
                'INSERT INTO appointments (tenant_id, clinic_id, patient_id, created_by, appointment_at, service_type)
                 VALUES (?, ?, ?, ?, ?, ?)'
            );
            $insert->execute([$tenant['id'], $clinicId, $patientId, $user['user_id'], $appointmentAt, $service]);
            $id = (string)$db->lastInsertId();
        },
    );
    pc_json(['id' => $id], 201);
}

function pc_mt_create_visit(PDO $db, array $user, array $tenant, array $config, array $body): never
{
    $id = '';
    $patientId = pc_mt_string($body, 'patient_id', 36);
    $clinicId = pc_mt_string($body, 'clinic_id', 36);
    $clinicId = (string)pc_mt_clinic($db, $tenant['id'], (string)$clinicId)['id'];
    if (!pc_mt_patient_exists($db, $tenant['id'], (string)$patientId)) {
        throw new ApiError('The selected patient is not available in this clinic.', 404);
    }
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
    pc_mt_audited_mutation(
        $db, $user, $tenant, $config, 'visit.created', 'visit', $id,
        ['patient_id', 'clinic_id', 'visited_at', 'chief_complaint', 'history', 'diagnosis', 'treatment_plan', 'clinical_notes'],
        static function () use ($db, &$id, $tenant, $user, $patientId, $clinicId, $visitedAt, $caseType, $fields): void {
            $insert = $db->prepare(
                'INSERT INTO patient_records
                 (tenant_id, patient_id, clinic_id, case_type_id, created_by, visited_at,
                  chief_complaint, history, diagnosis, treatment_plan, clinical_notes)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $insert->execute([
                $tenant['id'], $patientId, $clinicId, $caseType === null || $caseType === '' ? null : (int)$caseType,
                $user['user_id'], $visitedAt, $fields['chief_complaint'], $fields['history'],
                $fields['diagnosis'], $fields['treatment_plan'], $fields['clinical_notes'],
            ]);
            $id = (string)$db->lastInsertId();
        },
    );
    pc_json(['id' => $id], 201);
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

function pc_mt_module_list(PDO $db, array $tenant, string $module): array
{
    $tenantId = $tenant['id'];
    switch ($module) {
        case 'patients':
            $query = $db->prepare(
                'SELECT id, patient_code, full_name, phone, email, date_of_birth, age_years, clinic_id, created_at
                 FROM patients WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 100'
            );
            $query->execute([$tenantId]);
            return ['patients' => $query->fetchAll()];
        case 'appointments':
            $query = $db->prepare(
                'SELECT a.id, a.patient_id, a.clinic_id, a.appointment_at, a.service_type, a.status,
                        p.full_name AS patient_name, p.patient_code, c.name AS clinic_name
                 FROM appointments a
                 JOIN patients p ON p.id = a.patient_id AND p.tenant_id = a.tenant_id
                 JOIN clinics c ON c.id = a.clinic_id AND c.tenant_id = a.tenant_id
                 WHERE a.tenant_id = ? ORDER BY a.appointment_at DESC LIMIT 100'
            );
            $query->execute([$tenantId]);
            return ['appointments' => $query->fetchAll()];
        case 'visits':
            $query = $db->prepare(
                'SELECT r.id, r.patient_id, r.clinic_id, r.visited_at, r.chief_complaint,
                        r.history, r.diagnosis, r.treatment_plan, r.clinical_notes,
                        p.full_name AS patient_name, p.patient_code, c.name AS clinic_name
                 FROM patient_records r
                 JOIN patients p ON p.id = r.patient_id AND p.tenant_id = r.tenant_id
                 JOIN clinics c ON c.id = r.clinic_id AND c.tenant_id = r.tenant_id
                 WHERE r.tenant_id = ? ORDER BY r.visited_at DESC LIMIT 100'
            );
            $query->execute([$tenantId]);
            return ['visits' => $query->fetchAll()];
        case 'revenue':
            $query = $db->prepare(
                'SELECT r.id, r.invoice_number, r.clinic_id, r.patient_id, r.description, r.amount,
                        r.gross_amount, r.discount_amount, r.amount_paid, r.balance_amount,
                        r.payment_status, r.payment_mode, r.paid_at, r.created_at,
                        p.full_name AS patient_name, c.name AS clinic_name
                 FROM revenue_entries r
                 JOIN clinics c ON c.id = r.clinic_id AND c.tenant_id = r.tenant_id
                 LEFT JOIN patients p ON p.id = r.patient_id AND p.tenant_id = r.tenant_id
                 WHERE r.tenant_id = ? ORDER BY r.created_at DESC LIMIT 100'
            );
            $query->execute([$tenantId]);
            return ['revenue' => $query->fetchAll()];
        case 'expenses':
            $query = $db->prepare(
                'SELECT e.id, e.clinic_id, e.category, e.description, e.amount, e.spent_at,
                        c.name AS clinic_name
                 FROM expenses e LEFT JOIN clinics c ON c.id = e.clinic_id AND c.tenant_id = e.tenant_id
                 WHERE e.tenant_id = ? ORDER BY e.spent_at DESC LIMIT 100'
            );
            $query->execute([$tenantId]);
            return ['expenses' => $query->fetchAll()];
        case 'seminars':
            $query = $db->prepare(
                'SELECT s.id, s.title, s.seminar_at, s.slots,
                        (SELECT COUNT(*) FROM seminar_registrations r
                         WHERE r.seminar_id = s.id AND r.tenant_id = s.tenant_id) AS registration_count
                 FROM seminars s WHERE s.tenant_id = ? ORDER BY s.seminar_at DESC LIMIT 100'
            );
            $query->execute([$tenantId]);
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
        'revenue' => ['gross_amount', 'discount_amount', 'amount_paid', 'payment_mode', 'description', 'payment_remarks'],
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
                'paid_at' => $paid > 0 ? ($current['paid_at'] ?? gmdate('Y-m-d H:i:s')) : null,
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
        static function () use ($db, $table, $set, $params, $id): void {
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
        $counts = [];
        foreach ($modules as $module => $configModule) {
            try {
                pc_mt_require_permission($db, $user, $configModule['permission'] . '.view');
            } catch (ApiError $error) {
                if ($error->status === 403) {
                    $counts[$module] = null;
                    continue;
                }
                throw $error;
            }
            $table = $configModule['table'];
            $query = $db->prepare("SELECT COUNT(*) FROM {$table} WHERE tenant_id = ?");
            $query->execute([$tenant['id']]);
            $counts[$module] = (int)$query->fetchColumn();
        }
        pc_json(['tenant' => $tenant, 'counts' => $counts]);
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

    if ($method === 'GET') {
        $id = trim((string)($_GET['id'] ?? ''));
        if ($id !== '') {
            pc_json(['item' => pc_mt_module_read_one($db, $tenant, $module, $id)]);
        }
        pc_json(pc_mt_module_list($db, $tenant, $module));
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
