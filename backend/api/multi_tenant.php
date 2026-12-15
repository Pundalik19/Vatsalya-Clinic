<?php
declare(strict_types=1);

require_once __DIR__ . '/multi_tenant_modules.php';
require_once __DIR__ . '/public_tenant.php';

function pc_mt_permissions(): array
{
    return [
        'appointments.view', 'appointments.create', 'appointments.update', 'appointments.delete',
        'patients.view', 'patients.create', 'patients.update', 'patients.delete',
        'visits.view', 'visits.create', 'visits.update', 'visits.delete',
        'revenue.view', 'revenue.create', 'revenue.update', 'revenue.delete',
        'prescriptions.view', 'prescriptions.create', 'prescriptions.update', 'prescriptions.delete',
        'prescriptions.master.manage',
        'reports.view',
        'expenses.view', 'expenses.create', 'expenses.update', 'expenses.delete',
        'seminars.view', 'seminars.create', 'seminars.update', 'seminars.delete',
        'clinics.view', 'audit.view',
    ];
}

function pc_mt_role_permissions(string $role): array
{
    $all = pc_mt_permissions();
    return match ($role) {
        'owner', 'admin' => $all,
        'doctor' => [
            'appointments.view', 'appointments.create', 'appointments.update',
            'clinics.view',
            'patients.view', 'patients.create', 'patients.update',
            'visits.view', 'visits.create', 'visits.update',
            'prescriptions.view', 'prescriptions.create', 'prescriptions.update',
            'revenue.view', 'revenue.create', 'revenue.update',
            'expenses.view', 'expenses.create',
            'seminars.view', 'seminars.create', 'seminars.update',
            'reports.view',
        ],
        'receptionist' => [
            'appointments.view', 'appointments.create', 'appointments.update',
            'clinics.view',
            'patients.view', 'patients.create',
        ],
        default => [],
    };
}

function pc_mt_host(): ?string
{
    $origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
    $originHost = parse_url($origin, PHP_URL_HOST);
    $host = strtolower(trim(is_string($originHost) ? $originHost : (string)($_SERVER['HTTP_HOST'] ?? '')));
    if ($host === '' || strlen($host) > 253 || str_contains($host, '/') || str_contains($host, '\\')) {
        return null;
    }
    $parsed = parse_url('https://' . $host, PHP_URL_HOST);
    if (!is_string($parsed) || $parsed === '') {
        return null;
    }
    return rtrim($parsed, '.');
}

function pc_mt_resolve_domain(PDO $db): ?array
{
    $host = pc_mt_host();
    if ($host === null) {
        return null;
    }
    $query = $db->prepare(
        'SELECT t.id, t.slug, t.name
         FROM tenant_domains d JOIN tenants t ON t.id = d.tenant_id
         WHERE d.hostname = ? AND d.is_verified = 1 AND t.is_active = 1
         LIMIT 1'
    );
    $query->execute([$host]);
    $tenant = $query->fetch();
    return $tenant ?: null;
}

function pc_mt_context(PDO $db, array $user, bool $required = true): ?array
{
    $tenantId = trim((string)($_SERVER['HTTP_X_TENANT_ID'] ?? ''));
    $tenant = null;
    if ($tenantId !== '') {
        if (!preg_match('/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i', $tenantId)) {
            throw new ApiError('Select a valid clinic workspace.');
        }
        $query = $db->prepare(
            'SELECT t.id, t.slug, t.name, m.role
             FROM tenant_memberships m JOIN tenants t ON t.id = m.tenant_id
             WHERE m.tenant_id = ? AND m.user_id = ? AND m.is_active = 1 AND t.is_active = 1
             LIMIT 1'
        );
        $query->execute([$tenantId, $user['user_id']]);
        $tenant = $query->fetch() ?: null;
    } else {
        $domainTenant = pc_mt_resolve_domain($db);
        if ($domainTenant !== null) {
            $query = $db->prepare(
                'SELECT t.id, t.slug, t.name, m.role
                 FROM tenant_memberships m JOIN tenants t ON t.id = m.tenant_id
                 WHERE m.tenant_id = ? AND m.user_id = ? AND m.is_active = 1 AND t.is_active = 1
                 LIMIT 1'
            );
            $query->execute([$domainTenant['id'], $user['user_id']]);
            $tenant = $query->fetch() ?: null;
        } else {
            $query = $db->prepare(
                'SELECT t.id, t.slug, t.name, m.role
                 FROM tenant_memberships m JOIN tenants t ON t.id = m.tenant_id
                 WHERE m.user_id = ? AND m.is_active = 1 AND t.is_active = 1
                 ORDER BY t.name'
            );
            $query->execute([$user['user_id']]);
            $memberships = $query->fetchAll();
            if (count($memberships) === 1) {
                $tenant = $memberships[0];
            } elseif (count($memberships) > 1) {
                throw new ApiError('Choose a clinic workspace before continuing.', 409);
            }
        }
    }

    if (!$tenant) {
        if ($required) {
            throw new ApiError('You do not have access to this clinic workspace.', 403);
        }
        return null;
    }

    $db->prepare('SET @pc_active_tenant_id = ?')->execute([$tenant['id']]);
    return $tenant;
}

function pc_mt_require_permission(PDO $db, array $user, string $permission): array
{
    if (!in_array($permission, pc_mt_permissions(), true)) {
        throw new ApiError('The requested permission is not recognised.', 500);
    }
    $tenant = pc_mt_context($db, $user);
    if (in_array($tenant['role'], ['owner', 'admin'], true)) {
        return $tenant;
    }

    $query = $db->prepare(
        'SELECT is_allowed FROM tenant_member_permissions
         WHERE tenant_id = ? AND user_id = ? AND permission_code = ?'
    );
    $query->execute([$tenant['id'], $user['user_id'], $permission]);
    $override = $query->fetchColumn();
    $allowed = $override === false
        ? in_array($permission, pc_mt_role_permissions($tenant['role']), true)
        : (bool)$override;
    if (!$allowed) {
        throw new ApiError('You do not have permission to perform this action in this clinic.', 403);
    }
    return $tenant;
}

function pc_mt_audit(
    PDO $db,
    array $user,
    array $tenant,
    string $action,
    string $resource,
    ?string $resourceId,
    array $changedFields,
    array $config,
): void {
    $ip = (string)($_SERVER['REMOTE_ADDR'] ?? '');
    $ipHash = $ip === '' ? null : hash_hmac('sha256', $ip, (string)$config['app_key']);
    $fields = array_values(array_unique(array_filter(
        $changedFields,
        static fn($field): bool => is_string($field) && preg_match('/^[a-z][a-z0-9_]{0,63}$/i', $field) === 1,
    )));
    $insert = $db->prepare(
        'INSERT INTO tenant_audit_logs
         (tenant_id, actor_id, action, resource_type, resource_id, changed_fields, request_method, ip_hash)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    $insert->execute([
        $tenant['id'],
        $user['user_id'],
        $action,
        $resource,
        $resourceId,
        json_encode($fields, JSON_THROW_ON_ERROR),
        strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET')),
        $ipHash,
    ]);
}

function pc_mt_require_tenant_admin(array $tenant): void
{
    if (!in_array($tenant['role'], ['owner', 'admin'], true)) {
        throw new ApiError('Only this clinic owner or administrator can manage its settings.', 403);
    }
}

function pc_mt_route(PDO $db, array $config, string $action, string $method): bool
{
    if (pc_mt_public_route($db, $config, $action, $method)) {
        return true;
    }
    if (pc_mt_report_route($db, $config, $action, $method)) {
        return true;
    }
    if (pc_mt_prescription_route($db, $config, $action, $method)) {
        return true;
    }
    if (pc_mt_module_route($db, $config, $action, $method)) {
        return true;
    }

    if (!str_starts_with($action, 'tenant-')) {
        return false;
    }

    $user = pc_user($db);
    if ($action === 'tenant-clinic-schedules') {
        $tenant = pc_mt_require_permission($db, $user, 'clinics.view');
        if ($method === 'GET') {
            $query = $db->prepare(
                'SELECT c.id, c.slug, c.name, c.slot_duration_minutes, c.appointments_per_slot,
                        s.day_of_week, s.session_number, s.opens_at, s.closes_at, s.is_active
                 FROM clinics c
                 LEFT JOIN clinic_schedules s
                   ON s.clinic_id = c.id AND s.tenant_id = c.tenant_id
                 WHERE c.tenant_id = ? AND c.is_active = 1
                 ORDER BY c.name, s.day_of_week, s.session_number'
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
                        'slot_duration_minutes' => (int)$row['slot_duration_minutes'],
                        'appointments_per_slot' => (int)$row['appointments_per_slot'],
                        'schedules' => [],
                    ];
                }
                if ($row['day_of_week'] !== null) {
                    $clinics[$slug]['schedules'][] = [
                        'day_of_week' => (int)$row['day_of_week'],
                        'session_number' => (int)$row['session_number'],
                        'opens_at' => substr((string)$row['opens_at'], 0, 5),
                        'closes_at' => substr((string)$row['closes_at'], 0, 5),
                        'is_active' => (bool)$row['is_active'],
                    ];
                }
            }
            pc_json(['clinics' => array_values($clinics)]);
        }
        if ($method === 'PUT') {
            pc_mt_require_tenant_admin($tenant);
            $body = pc_body();
            $clinicSlug = strtolower(trim((string)($body['clinic_slug'] ?? '')));
            if (!preg_match('/^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/', $clinicSlug)) {
                throw new ApiError('Choose a valid clinic.');
            }
            $slotDuration = filter_var($body['slot_duration_minutes'] ?? null, FILTER_VALIDATE_INT);
            $appointmentsPerSlot = filter_var($body['appointments_per_slot'] ?? null, FILTER_VALIDATE_INT);
            if (!in_array($slotDuration, [15, 30], true)) {
                throw new ApiError('Choose a 15- or 30-minute appointment slot.');
            }
            if ($appointmentsPerSlot === false || $appointmentsPerSlot < 1 || $appointmentsPerSlot > 100) {
                throw new ApiError('Choose between 1 and 100 appointments per slot.');
            }
            $schedules = $body['schedules'] ?? null;
            if (!is_array($schedules) || count($schedules) !== 14) {
                throw new ApiError('Provide two daily sessions for each day of the week.');
            }
            $validated = [];
            foreach ($schedules as $schedule) {
                if (!is_array($schedule)) {
                    throw new ApiError('Enter a valid clinic schedule.');
                }
                $day = filter_var($schedule['day_of_week'] ?? null, FILTER_VALIDATE_INT);
                $session = filter_var($schedule['session_number'] ?? null, FILTER_VALIDATE_INT);
                $active = $schedule['is_active'] ?? null;
                $opensAt = trim((string)($schedule['opens_at'] ?? ''));
                $closesAt = trim((string)($schedule['closes_at'] ?? ''));
                if (
                    $day === false || $day < 1 || $day > 7
                    || $session === false || $session < 1 || $session > 2
                    || isset($validated[$day][$session])
                    || !is_bool($active)
                ) {
                    throw new ApiError('Enter exactly two valid sessions for each day of the week.');
                }
                $openMinutes = 0;
                $closeMinutes = 0;
                if ($active) {
                    foreach ([$opensAt, $closesAt] as $time) {
                        if (preg_match('/^([01]\d|2[0-3]):([0-5]\d)$/', $time) !== 1) {
                            throw new ApiError('Enter valid clinic opening and closing times.');
                        }
                    }
                    [$openHour, $openMinute] = array_map('intval', explode(':', $opensAt));
                    [$closeHour, $closeMinute] = array_map('intval', explode(':', $closesAt));
                    $openMinutes = $openHour * 60 + $openMinute;
                    $closeMinutes = $closeHour * 60 + $closeMinute;
                    $durationMinutes = $closeMinutes - $openMinutes;
                    if ($durationMinutes < $slotDuration || $durationMinutes % $slotDuration !== 0) {
                        throw new ApiError(
                            'Each active session must fit complete appointment slots using the selected slot length.',
                        );
                    }
                } else {
                    $opensAt = '00:00';
                    $closesAt = '00:00';
                }
                $validated[$day][$session] = [
                    $opensAt . ':00',
                    $closesAt . ':00',
                    $active ? 1 : 0,
                    $openMinutes,
                    $closeMinutes,
                ];
            }
            if (count($validated) !== 7) {
                throw new ApiError('Provide two daily sessions for each day of the week.');
            }
            ksort($validated);
            foreach ($validated as $sessions) {
                if (!isset($sessions[1], $sessions[2])) {
                    throw new ApiError('Provide exactly two sessions for each day of the week.');
                }
                foreach ([1, 2] as $sessionNumber) {
                    if ($sessions[$sessionNumber][2] === 0) {
                        continue;
                    }
                    for ($other = 1; $other <= 2; $other++) {
                        if ($other === $sessionNumber || $sessions[$other][2] === 0) {
                            continue;
                        }
                        if (
                            $sessions[$sessionNumber][3] < $sessions[$other][4]
                            && $sessions[$other][3] < $sessions[$sessionNumber][4]
                        ) {
                            throw new ApiError('Clinic sessions on the same day cannot overlap.');
                        }
                    }
                }
            }

            $db->beginTransaction();
            try {
                $clinicQuery = $db->prepare(
                    'SELECT id FROM clinics
                     WHERE tenant_id = ? AND slug = ? AND is_active = 1
                     FOR UPDATE'
                );
                $clinicQuery->execute([$tenant['id'], $clinicSlug]);
                $clinicId = $clinicQuery->fetchColumn();
                if (!$clinicId) {
                    throw new ApiError('The selected clinic is not available in this workspace.', 404);
                }
                $db->prepare(
                    'UPDATE clinics SET slot_duration_minutes = ?, appointments_per_slot = ?
                     WHERE id = ? AND tenant_id = ?'
                )->execute([$slotDuration, $appointmentsPerSlot, $clinicId, $tenant['id']]);
                $db->prepare('DELETE FROM clinic_schedules WHERE tenant_id = ? AND clinic_id = ?')
                    ->execute([$tenant['id'], $clinicId]);
                $insert = $db->prepare(
                    'INSERT INTO clinic_schedules
                     (tenant_id, clinic_id, day_of_week, session_number, opens_at, closes_at, is_active)
                     VALUES (?, ?, ?, ?, ?, ?, ?)'
                );
                foreach ($validated as $day => $sessions) {
                    foreach ($sessions as $sessionNumber => [$opensAt, $closesAt, $active]) {
                        $insert->execute([
                            $tenant['id'], $clinicId, $day, $sessionNumber, $opensAt, $closesAt, $active,
                        ]);
                    }
                }
                pc_mt_audit(
                    $db,
                    $user,
                    $tenant,
                    'clinic.schedule_updated',
                    'clinic',
                    (string)$clinicId,
                    ['schedules', 'slot_duration_minutes', 'appointments_per_slot'],
                    $config,
                );
                $db->commit();
            } catch (Throwable $error) {
                if ($db->inTransaction()) {
                    $db->rollBack();
                }
                throw $error;
            }
            pc_json(['updated' => true]);
        }
        throw new ApiError('Method not allowed.', 405);
    }

    if ($action === 'tenant-create' && $method === 'POST') {
        if (($config['allow_user_tenant_creation'] ?? false) !== true) {
            throw new ApiError('Clinic workspaces are provisioned privately by the deployment administrator.', 403);
        }
        $body = pc_body();
        $name = pc_required($body, 'name', 160);
        $clinicName = pc_required($body, 'clinic_name', 120);
        $clinicAddress = pc_required($body, 'address', 255);
        $clinicPhone = pc_required($body, 'phone', 32);
        $slug = strtolower(trim((string)($body['slug'] ?? '')));
        if (!preg_match('/^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/', $slug)) {
            throw new ApiError('Choose a clinic URL name using 3–63 lowercase letters, numbers, or hyphens.');
        }
        $tenantId = pc_uuid();
        $mapUrl = trim((string)($body['map_url'] ?? ''));
        if ($mapUrl !== '' && (filter_var($mapUrl, FILTER_VALIDATE_URL) === false
            || parse_url($mapUrl, PHP_URL_SCHEME) !== 'https')) {
            throw new ApiError('Enter a secure HTTPS maps link or leave it blank.');
        }
        $db->beginTransaction();
        try {
            $db->prepare('INSERT INTO tenants (id, slug, name) VALUES (?, ?, ?)')->execute([$tenantId, $slug, $name]);
            $db->prepare(
                'INSERT INTO clinics (tenant_id, slug, name, address, phone, map_url)
                 VALUES (?, ?, ?, ?, ?, ?)'
            )->execute([$tenantId, $slug, $clinicName, $clinicAddress, $clinicPhone, $mapUrl]);
            $clinicId = (string)$db->lastInsertId();
            $db->prepare(
                "INSERT INTO tenant_memberships (tenant_id, user_id, role) VALUES (?, ?, 'owner')"
            )->execute([$tenantId, $user['user_id']]);
            $tenant = ['id' => $tenantId, 'slug' => $slug, 'name' => $name, 'role' => 'owner'];
            pc_mt_audit(
                $db,
                $user,
                $tenant,
                'tenant.created',
                'tenant',
                $tenantId,
                ['name', 'slug', 'clinic_name', 'address', 'phone'],
                $config,
            );
            $db->commit();
        } catch (Throwable $error) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            if ($error instanceof PDOException && $error->getCode() === '23000') {
                throw new ApiError('That clinic URL name is already in use.', 409);
            }
            throw $error;
        }
        pc_json(['tenant' => $tenant, 'clinic_id' => $clinicId], 201);
    }

    if ($action === 'tenant-memberships' && $method === 'GET') {
        $query = $db->prepare(
            'SELECT t.id, t.slug, t.name, m.role
             FROM tenant_memberships m JOIN tenants t ON t.id = m.tenant_id
             WHERE m.user_id = ? AND m.is_active = 1 AND t.is_active = 1
             ORDER BY t.name'
        );
        $query->execute([$user['user_id']]);
        pc_json(['memberships' => $query->fetchAll()]);
    }

    if ($action === 'tenant-members') {
        $tenant = pc_mt_context($db, $user);
        if ($method === 'GET') {
            pc_mt_require_tenant_admin($tenant);
            $query = $db->prepare(
                'SELECT p.id, p.user_id, p.full_name, p.phone, m.role, m.clinical_specialty, m.is_active, m.created_at
                 FROM tenant_memberships m JOIN profiles p ON p.user_id = m.user_id
                 WHERE m.tenant_id = ? ORDER BY p.full_name'
            );
            $query->execute([$tenant['id']]);
            pc_json(['members' => $query->fetchAll()]);
        }
        if ($method === 'POST') {
            pc_mt_require_tenant_admin($tenant);
            $body = pc_body();
            $phone = pc_normalize_auth_phone(pc_required($body, 'phone', 32));
            if ($phone === null) {
                throw new ApiError('Enter a valid staff mobile number.');
            }
            $fullName = pc_mt_string($body, 'full_name', 120, false);
            $password = (string)($body['password'] ?? '');
            $role = trim((string)($body['role'] ?? ''));
            if (!in_array($role, ['admin', 'doctor', 'receptionist', 'custom'], true)) {
                throw new ApiError('Choose a valid clinic role.');
            }
            $specialty = $body['clinical_specialty'] ?? null;
            if ($specialty !== null && !in_array($specialty, ['gynecologist', 'pediatrician', 'ophthalmologist', 'both'], true)) {
                throw new ApiError('Choose a valid doctor specialty.');
            }
            if ($role !== 'doctor' && $specialty !== null) {
                throw new ApiError('Only a doctor can be assigned a clinical specialty.');
            }
            $profileQuery = $db->prepare('SELECT user_id FROM profiles WHERE phone = ?');
            $profileQuery->execute([$phone]);
            $memberId = $profileQuery->fetchColumn();
            $createdAccount = !$memberId;
            if ($createdAccount) {
                if ($fullName === null || mb_strlen($fullName) < 2) {
                    throw new ApiError('Enter the new staff member’s full name.');
                }
                if (mb_strlen($password) < 10 || strlen($password) > 72) {
                    throw new ApiError('Set an initial password with at least 10 characters and no more than 72 UTF-8 bytes.');
                }
                $memberId = pc_uuid();
            } elseif ($fullName !== null || $password !== '') {
                throw new ApiError('This mobile number already has an account. Clear the new-account fields and add the existing user.');
            }
            if ($memberId === $user['user_id']) {
                throw new ApiError('The clinic owner cannot be added as another staff member.');
            }
            $existingQuery = $db->prepare(
                'SELECT role, is_active FROM tenant_memberships WHERE tenant_id = ? AND user_id = ?'
            );
            $existingQuery->execute([$tenant['id'], $memberId]);
            $existingMembership = $existingQuery->fetch();
            if ($existingMembership && $existingMembership['role'] === 'owner') {
                throw new ApiError('The clinic owner’s role cannot be changed.');
            }
            $auditAction = $existingMembership ? 'membership.updated' : 'membership.created';
            $auditFields = ['role'];
            if ($createdAccount) $auditFields[] = 'account_created';
            if ($role === 'doctor') $auditFields[] = 'clinical_specialty';
            $resetPermissions = $existingMembership && (
                $existingMembership['role'] !== $role || !(bool)$existingMembership['is_active']
            );
            if ($existingMembership && !(bool)$existingMembership['is_active']) {
                $auditFields[] = 'is_active';
            }
            if ($resetPermissions) {
                $permissionCount = $db->prepare(
                    'SELECT COUNT(*) FROM tenant_member_permissions WHERE tenant_id = ? AND user_id = ?'
                );
                $permissionCount->execute([$tenant['id'], $memberId]);
                if ((int)$permissionCount->fetchColumn() > 0) {
                    $auditFields[] = 'permissions';
                }
            }
            $db->beginTransaction();
            try {
                if ($resetPermissions) {
                    $db->prepare(
                        'DELETE FROM tenant_member_permissions WHERE tenant_id = ? AND user_id = ?'
                    )->execute([$tenant['id'], $memberId]);
                }
                if ($createdAccount) {
                    $db->prepare(
                        'INSERT INTO profiles (user_id, full_name, phone, password_hash)
                         VALUES (?, ?, ?, ?)'
                    )->execute([$memberId, $fullName, $phone, password_hash($password, PASSWORD_DEFAULT)]);
                }
                $db->prepare(
                    'INSERT INTO tenant_memberships (tenant_id, user_id, role, clinical_specialty)
                     VALUES (?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE role = VALUES(role),
                         clinical_specialty = VALUES(clinical_specialty), is_active = 1'
                )->execute([$tenant['id'], $memberId, $role, $specialty]);
                pc_mt_audit(
                    $db,
                    $user,
                    $tenant,
                    $auditAction,
                    'membership',
                    (string)$memberId,
                    $auditFields,
                    $config,
                );
                $db->commit();
            } catch (Throwable $error) {
                if ($db->inTransaction()) {
                    $db->rollBack();
                }
                if ($error instanceof PDOException && $error->getCode() === '23000') {
                    throw new ApiError('An account with this mobile number was created at the same time. Add the existing account instead.', 409);
                }
                throw $error;
            }
            pc_json(['ok' => true, 'created_account' => $createdAccount], 201);
        }
        throw new ApiError('Unsupported clinic staff operation.', 405);
    }

    if ($action === 'tenant-member-specialty' && $method === 'PATCH') {
        $tenant = pc_mt_context($db, $user);
        pc_mt_require_tenant_admin($tenant);
        $body = pc_body();
        $memberId = trim((string)($body['user_id'] ?? ''));
        $specialty = $body['clinical_specialty'] ?? null;
        if (
            $memberId === ''
            || ($specialty !== null && !in_array($specialty, ['gynecologist', 'pediatrician', 'ophthalmologist', 'both'], true))
        ) {
            throw new ApiError('Choose a valid doctor and clinical specialty.');
        }
        $member = $db->prepare(
            'SELECT role FROM tenant_memberships WHERE tenant_id = ? AND user_id = ? AND is_active = 1'
        );
        $member->execute([$tenant['id'], $memberId]);
        if ($member->fetchColumn() !== 'doctor') {
            throw new ApiError('Only an active doctor can be assigned a specialty.', 404);
        }
        $db->beginTransaction();
        try {
            $db->prepare(
                'UPDATE tenant_memberships SET clinical_specialty = ? WHERE tenant_id = ? AND user_id = ?'
            )->execute([$specialty, $tenant['id'], $memberId]);
            pc_mt_audit(
                $db,
                $user,
                $tenant,
                'membership.specialty_updated',
                'membership',
                $memberId,
                ['clinical_specialty'],
                $config,
            );
            $db->commit();
        } catch (Throwable $error) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $error;
        }
        pc_json(['ok' => true]);
    }

    if ($action === 'tenant-member-status' && $method === 'PATCH') {
        $tenant = pc_mt_context($db, $user);
        pc_mt_require_tenant_admin($tenant);
        $body = pc_body();
        $memberId = trim((string)($body['user_id'] ?? ''));
        $isActive = $body['is_active'] ?? null;
        if ($memberId === '' || !is_bool($isActive)) {
            throw new ApiError('Provide a member and a valid active status.');
        }
        if ($memberId === $user['user_id']) {
            throw new ApiError('You cannot deactivate your own clinic membership.');
        }
        $member = $db->prepare(
            'SELECT role FROM tenant_memberships WHERE tenant_id = ? AND user_id = ?'
        );
        $member->execute([$tenant['id'], $memberId]);
        $memberRole = $member->fetchColumn();
        if ($memberRole === false || $memberRole === 'owner') {
            throw new ApiError('The selected clinic member cannot be changed.', 404);
        }
        $db->beginTransaction();
        try {
            $db->prepare(
                'UPDATE tenant_memberships SET is_active = ? WHERE tenant_id = ? AND user_id = ?'
            )->execute([(int)$isActive, $tenant['id'], $memberId]);
            pc_mt_audit(
                $db,
                $user,
                $tenant,
                $isActive ? 'membership.activated' : 'membership.deactivated',
                'membership',
                $memberId,
                ['is_active'],
                $config,
            );
            $db->commit();
        } catch (Throwable $error) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $error;
        }
        pc_json(['ok' => true]);
    }

    if ($action === 'tenant-permissions' && $method === 'GET') {
        pc_mt_context($db, $user);
        pc_json(['permissions' => pc_mt_permissions(), 'role_defaults' => [
            'owner' => pc_mt_role_permissions('owner'),
            'admin' => pc_mt_role_permissions('admin'),
            'doctor' => pc_mt_role_permissions('doctor'),
            'receptionist' => pc_mt_role_permissions('receptionist'),
            'custom' => [],
        ]]);
    }

    if ($action === 'tenant-member-permissions') {
        $tenant = pc_mt_context($db, $user);
        pc_mt_require_tenant_admin($tenant);
        $memberId = trim((string)($_GET['user_id'] ?? ''));
        if ($memberId === '') {
            throw new ApiError('Choose a clinic member.');
        }
        $membership = $db->prepare(
            'SELECT role FROM tenant_memberships WHERE tenant_id = ? AND user_id = ? AND is_active = 1'
        );
        $membership->execute([$tenant['id'], $memberId]);
        $role = $membership->fetchColumn();
        if ($role === false) {
            throw new ApiError('The selected user is not an active member of this clinic.', 404);
        }
        if ($method === 'GET') {
            $query = $db->prepare(
                'SELECT permission_code, is_allowed FROM tenant_member_permissions
                 WHERE tenant_id = ? AND user_id = ? ORDER BY permission_code'
            );
            $query->execute([$tenant['id'], $memberId]);
            pc_json([
                'role' => $role,
                'permissions' => pc_mt_permissions(),
                'defaults' => pc_mt_role_permissions((string)$role),
                'overrides' => $query->fetchAll(),
            ]);
        }
        if ($method === 'PUT') {
            if ($role === 'owner') {
                throw new ApiError('Owner permissions cannot be changed.');
            }
            $body = pc_body();
            $grants = $body['permissions'] ?? null;
            if (!is_array($grants) || count($grants) > count(pc_mt_permissions())) {
                throw new ApiError('Provide a valid permission list.');
            }
            foreach ($grants as $permission => $allowed) {
                if (!in_array($permission, pc_mt_permissions(), true) || !is_bool($allowed)) {
                    throw new ApiError('The permission list contains an invalid entry.');
                }
            }
            $db->beginTransaction();
            try {
                $db->prepare(
                    'DELETE FROM tenant_member_permissions WHERE tenant_id = ? AND user_id = ?'
                )->execute([$tenant['id'], $memberId]);
                $insert = $db->prepare(
                    'INSERT INTO tenant_member_permissions (tenant_id, user_id, permission_code, is_allowed, updated_by)
                     VALUES (?, ?, ?, ?, ?)'
                );
                foreach ($grants as $permission => $allowed) {
                    $insert->execute([$tenant['id'], $memberId, $permission, (int)$allowed, $user['user_id']]);
                }
                pc_mt_audit(
                    $db,
                    $user,
                    $tenant,
                    'membership.permissions_updated',
                    'membership',
                    $memberId,
                    ['permissions'],
                    $config,
                );
                $db->commit();
            } catch (Throwable $error) {
                if ($db->inTransaction()) {
                    $db->rollBack();
                }
                throw $error;
            }
            pc_json(['ok' => true]);
        }
        throw new ApiError('Unsupported permission operation.', 405);
    }

    if ($action === 'tenant-domains') {
        $tenant = pc_mt_context($db, $user);
        pc_mt_require_tenant_admin($tenant);
        if ($method === 'GET') {
            $query = $db->prepare(
                'SELECT id, hostname, verification_token, is_verified, verified_at, created_at
                 FROM tenant_domains WHERE tenant_id = ? ORDER BY created_at DESC'
            );
            $query->execute([$tenant['id']]);
            pc_json(['domains' => $query->fetchAll()]);
        }
        if ($method === 'POST') {
            $hostname = strtolower(rtrim(pc_required(pc_body(), 'hostname', 253), '.'));
            if (
                filter_var($hostname, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME) === false
                || !str_contains($hostname, '.')
            ) {
                throw new ApiError('Enter a valid clinic domain name, without https:// or a path.');
            }
            $domainId = pc_uuid();
            $verificationToken = bin2hex(random_bytes(32));
            $db->beginTransaction();
            try {
                $db->prepare(
                    'INSERT INTO tenant_domains (id, tenant_id, hostname, verification_token)
                     VALUES (?, ?, ?, ?)'
                )->execute([$domainId, $tenant['id'], $hostname, $verificationToken]);
                pc_mt_audit($db, $user, $tenant, 'domain.added', 'domain', $domainId, ['hostname'], $config);
                $db->commit();
            } catch (Throwable $error) {
                if ($db->inTransaction()) {
                    $db->rollBack();
                }
                if ($error instanceof PDOException && $error->getCode() === '23000') {
                    throw new ApiError('That domain is already connected to a clinic.', 409);
                }
                throw $error;
            }
            pc_json([
                'domain' => [
                    'id' => $domainId,
                    'hostname' => $hostname,
                    'verification_token' => $verificationToken,
                    'is_verified' => false,
                ],
                'verification_record' => '_' . $tenant['slug'] . '-clinic-verification.' . $hostname,
            ], 201);
        }
        if ($method === 'DELETE') {
            $domainId = trim((string)($_GET['id'] ?? ''));
            if ($domainId === '') {
                throw new ApiError('Choose a clinic domain to remove.');
            }
            $query = $db->prepare(
                'SELECT hostname FROM tenant_domains WHERE id = ? AND tenant_id = ?'
            );
            $query->execute([$domainId, $tenant['id']]);
            if (!$query->fetchColumn()) {
                throw new ApiError('The domain could not be found for this clinic.', 404);
            }
            $db->beginTransaction();
            try {
                $db->prepare('DELETE FROM tenant_domains WHERE id = ? AND tenant_id = ?')
                    ->execute([$domainId, $tenant['id']]);
                pc_mt_audit($db, $user, $tenant, 'domain.removed', 'domain', $domainId, ['hostname'], $config);
                $db->commit();
            } catch (Throwable $error) {
                if ($db->inTransaction()) {
                    $db->rollBack();
                }
                throw $error;
            }
            pc_json(['ok' => true]);
        }
        throw new ApiError('Unsupported clinic domain operation.', 405);
    }

    if ($action === 'tenant-domain-verify' && $method === 'POST') {
        $tenant = pc_mt_context($db, $user);
        pc_mt_require_tenant_admin($tenant);
        $domainId = trim((string)($_GET['id'] ?? ''));
        $query = $db->prepare(
            'SELECT hostname, verification_token FROM tenant_domains WHERE id = ? AND tenant_id = ?'
        );
        $query->execute([$domainId, $tenant['id']]);
        $domain = $query->fetch();
        if (!$domain) {
            throw new ApiError('The domain could not be found for this clinic.', 404);
        }
        $records = dns_get_record('_' . $tenant['slug'] . '-clinic-verification.' . $domain['hostname'], DNS_TXT);
        $verified = false;
        foreach ($records ?: [] as $record) {
            $txt = (string)($record['txt'] ?? '');
            if (hash_equals((string)$domain['verification_token'], trim($txt, '"'))) {
                $verified = true;
                break;
            }
        }
        if (!$verified) {
            throw new ApiError('The verification TXT record was not found. DNS changes may take time to propagate.', 409);
        }
        $db->beginTransaction();
        try {
            $db->prepare(
                'UPDATE tenant_domains SET is_verified = 1, verified_at = UTC_TIMESTAMP()
                 WHERE id = ? AND tenant_id = ?'
            )->execute([$domainId, $tenant['id']]);
            pc_mt_audit($db, $user, $tenant, 'domain.verified', 'domain', $domainId, ['is_verified'], $config);
            $db->commit();
        } catch (Throwable $error) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $error;
        }
        pc_json(['ok' => true]);
    }

    if ($action === 'tenant-audit' && $method === 'GET') {
        $tenant = pc_mt_require_permission($db, $user, 'audit.view');
        $limit = min(100, max(1, (int)($_GET['limit'] ?? 50)));
        $beforeId = isset($_GET['before_id']) ? max(0, (int)$_GET['before_id']) : PHP_INT_MAX;
        $query = $db->prepare(
            'SELECT a.id, a.actor_id, p.full_name AS actor_name, a.action, a.resource_type,
                    a.resource_id, a.changed_fields, a.request_method, a.created_at
             FROM tenant_audit_logs a JOIN profiles p ON p.user_id = a.actor_id
             WHERE a.tenant_id = ? AND a.id < ?
             ORDER BY a.id DESC LIMIT ' . $limit
        );
        $query->execute([$tenant['id'], $beforeId]);
        pc_json(['events' => $query->fetchAll()]);
    }

    throw new ApiError('Unsupported clinic administration operation.', 405);
}
