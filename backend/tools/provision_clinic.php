<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

function provision_uuid(): string
{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
    $hex = bin2hex($bytes);
    return substr($hex, 0, 8) . '-' . substr($hex, 8, 4) . '-' . substr($hex, 12, 4)
        . '-' . substr($hex, 16, 4) . '-' . substr($hex, 20);
}

function provision_required_string(array $source, string $key, int $maxLength): string
{
    if (!is_string($source[$key] ?? null)) {
        throw new RuntimeException("The '{$key}' value must be a string.");
    }
    $value = trim($source[$key]);
    if ($value === '' || strlen($value) > $maxLength) {
        throw new RuntimeException("The '{$key}' value is required and must be at most {$maxLength} characters.");
    }
    return $value;
}

function provision_uuid_value(array $source, string $key): string
{
    $value = strtolower(provision_required_string($source, $key, 36));
    if (preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/', $value) !== 1) {
        throw new RuntimeException("The '{$key}' value must be a profile user UUID.");
    }
    return $value;
}

function provision_slug(array $source, string $key, int $minimumLength = 3): string
{
    $value = strtolower(provision_required_string($source, $key, 63));
    if (strlen($value) < $minimumLength || preg_match('/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/', $value) !== 1) {
        throw new RuntimeException("The '{$key}' value must be a {$minimumLength}–63 character lowercase URL slug.");
    }
    return $value;
}

function provision_schedule(array $schedule): array
{
    if (count($schedule) !== 14) {
        throw new RuntimeException('Each clinic must define exactly two schedule sessions for all seven days.');
    }
    $validated = [];
    foreach ($schedule as $entry) {
        if (!is_array($entry)) {
            throw new RuntimeException('Each clinic schedule entry must be an object.');
        }
        if (array_diff(array_keys($entry), ['day_of_week', 'session_number', 'opens_at', 'closes_at', 'is_active']) !== []) {
            throw new RuntimeException('A schedule entry contains an unsupported field.');
        }
        $day = filter_var($entry['day_of_week'] ?? null, FILTER_VALIDATE_INT);
        $session = filter_var($entry['session_number'] ?? null, FILTER_VALIDATE_INT);
        $opens = $entry['opens_at'] ?? null;
        $closes = $entry['closes_at'] ?? null;
        $active = $entry['is_active'] ?? null;
        if (
            $day === false || $day < 1 || $day > 7
            || $session === false || $session < 1 || $session > 2
            || !is_string($opens) || preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $opens) !== 1
            || !is_string($closes) || preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $closes) !== 1
            || !is_bool($active)
            || ($active && $opens >= $closes)
        ) {
            throw new RuntimeException('A schedule entry has an invalid day, session, time, or active flag.');
        }
        $key = $day . ':' . $session;
        if (isset($validated[$key])) {
            throw new RuntimeException('Each day must have one entry for session 1 and one for session 2.');
        }
        $validated[$key] = [$day, $session, $opens . ':00', $closes . ':00', $active ? 1 : 0];
    }
    if (count($validated) !== 14) {
        throw new RuntimeException('Each day must have one entry for session 1 and one for session 2.');
    }
    return array_values($validated);
}

function provision_public_profile(array $profile): array
{
    $allowedFields = [
        'brand_name', 'brand_caption', 'clinic_name', 'hero_eyebrow', 'headline', 'description',
        'doctor_name', 'doctor_role', 'credentials', 'registration', 'experience', 'phone', 'email',
        'specialties', 'services', 'service_highlights',
    ];
    $unknownFields = array_diff(array_keys($profile), $allowedFields);
    if ($unknownFields !== []) {
        throw new RuntimeException('The public profile contains unsupported fields: ' . implode(', ', $unknownFields));
    }
    foreach (['brand_name', 'brand_caption', 'clinic_name', 'headline', 'description'] as $field) {
        provision_required_string($profile, $field, $field === 'description' ? 1000 : 160);
    }
    foreach (['hero_eyebrow', 'doctor_name', 'doctor_role', 'registration', 'experience', 'phone', 'email'] as $field) {
        if (isset($profile[$field]) && (!is_string($profile[$field]) || strlen($profile[$field]) > 190)) {
            throw new RuntimeException("The public profile '{$field}' value must be a string of at most 190 characters.");
        }
    }
    if (isset($profile['email']) && $profile['email'] !== '' && filter_var($profile['email'], FILTER_VALIDATE_EMAIL) === false) {
        throw new RuntimeException('The public profile email address is invalid.');
    }
    foreach (['specialties', 'services'] as $field) {
        if (!is_array($profile[$field] ?? null) || count($profile[$field]) < 1 || count($profile[$field]) > 30) {
            throw new RuntimeException("The public profile must contain between 1 and 30 {$field}.");
        }
        foreach ($profile[$field] as $choice) {
            if (!is_array($choice)) {
                throw new RuntimeException("Each public profile {$field} entry must be an object.");
            }
            if (array_diff(array_keys($choice), ['value', 'label', 'description']) !== []) {
                throw new RuntimeException("A public profile {$field} entry contains an unsupported field.");
            }
            $value = provision_required_string($choice, 'value', 40);
            if (preg_match('/^[A-Za-z0-9_-]+$/', $value) !== 1) {
                throw new RuntimeException("The public profile {$field} values may contain only letters, numbers, underscores, and hyphens.");
            }
            provision_required_string($choice, 'label', 100);
            if (isset($choice['description']) && strlen((string)$choice['description']) > 200) {
                throw new RuntimeException("A public profile {$field} description is too long.");
            }
        }
    }
    foreach (['credentials', 'service_highlights'] as $field) {
        if (isset($profile[$field]) && (!is_array($profile[$field]) || count($profile[$field]) > 30)) {
            throw new RuntimeException("The public profile '{$field}' value must be a list of at most 30 items.");
        }
        foreach ($profile[$field] ?? [] as $item) {
            if (!is_string($item) || trim($item) === '' || strlen($item) > 160) {
                throw new RuntimeException("Each public profile '{$field}' item must be a non-empty string of at most 160 characters.");
            }
        }
    }
    return $profile;
}

try {
    if ($argc !== 2) {
        throw new RuntimeException('Usage: php backend/tools/provision_clinic.php <clinic-site.json>');
    }
    $inputPath = realpath($argv[1]);
    $examplePath = realpath(__DIR__ . '/../examples');
    if ($inputPath === false || $examplePath === false || !str_starts_with($inputPath, $examplePath . DIRECTORY_SEPARATOR)) {
        throw new RuntimeException('The clinic JSON file must be inside backend/examples. Copy the example there and edit the copy.');
    }

    $apiConfigPath = __DIR__ . '/../api/config.php';
    if (!is_file($apiConfigPath)) {
        throw new RuntimeException('The shared API backend/api/config.php is missing.');
    }
    $config = require $apiConfigPath;
    if (!is_array($config) || !is_array($config['database'] ?? null)) {
        throw new RuntimeException('The shared API database configuration is invalid.');
    }
    $dbConfig = $config['database'];
    $dsn = 'mysql:host=' . $dbConfig['host'] . ';dbname=' . $dbConfig['name']
        . ';charset=' . ($dbConfig['charset'] ?? 'utf8mb4');
    $db = new PDO($dsn, (string)$dbConfig['user'], (string)$dbConfig['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);

    $json = file_get_contents($inputPath);
    if ($json === false) {
        throw new RuntimeException('The clinic JSON file could not be read.');
    }
    $input = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
    if (!is_array($input)) {
        throw new RuntimeException('The clinic JSON root must be an object.');
    }
    if (array_diff(
        array_keys($input),
        ['provisioned_by_user_id', 'owner_user_id', 'tenant', 'site', 'clinics'],
    ) !== []) {
        throw new RuntimeException('The clinic JSON contains unsupported top-level fields.');
    }

    $actorId = provision_uuid_value($input, 'provisioned_by_user_id');
    $ownerId = provision_uuid_value($input, 'owner_user_id');
    $tenantInput = $input['tenant'] ?? null;
    $siteInput = $input['site'] ?? null;
    $clinicInputs = $input['clinics'] ?? null;
    if (
        !is_array($tenantInput) || !is_array($siteInput) || !is_array($clinicInputs)
        || count($clinicInputs) < 1 || count($clinicInputs) > 20
    ) {
        throw new RuntimeException('The JSON must define a tenant, a public site, and between 1 and 20 clinic locations.');
    }
    if (array_diff(array_keys($tenantInput), ['slug', 'name']) !== []) {
        throw new RuntimeException('Tenant configuration contains an unsupported field.');
    }
    if (array_diff(array_keys($siteInput), ['path_slug', 'template_key', 'profile']) !== []) {
        throw new RuntimeException('Public site configuration contains an unsupported field.');
    }

    $tenantSlug = provision_slug($tenantInput, 'slug');
    $tenantName = provision_required_string($tenantInput, 'name', 160);
    $pathSlug = provision_slug($siteInput, 'path_slug', 2);
    $reservedSlugs = [
        'admin', 'api', 'appointments', 'assets', 'book', 'contact', 'fonts',
        'images', 'login', 'seminar', 'sitemap', 'uploads',
    ];
    if (in_array($pathSlug, $reservedSlugs, true)) {
        throw new RuntimeException("The public path '{$pathSlug}' is reserved by the application.");
    }
    $templateKey = provision_required_string($siteInput, 'template_key', 40);
    if (preg_match('/^[a-z][a-z0-9-]*$/', $templateKey) !== 1) {
        throw new RuntimeException('The public site template key is invalid.');
    }
    $profileInput = $siteInput['profile'] ?? null;
    if (!is_array($profileInput)) {
        throw new RuntimeException('The public site profile must be an object.');
    }
    $publicProfile = provision_public_profile($profileInput);
    $clinics = [];
    $seenClinicSlugs = [];
    foreach ($clinicInputs as $clinicInput) {
        if (!is_array($clinicInput)) {
            throw new RuntimeException('Each clinic location must be an object.');
        }
        if (array_diff(
            array_keys($clinicInput),
            ['slug', 'name', 'address', 'phone', 'map_url', 'slot_duration_minutes', 'appointments_per_slot', 'schedules'],
        ) !== []) {
            throw new RuntimeException('A clinic location contains an unsupported field.');
        }
        $slug = provision_slug($clinicInput, 'slug');
        if (strlen($slug) > 40 || isset($seenClinicSlugs[$slug])) {
            throw new RuntimeException('Clinic URL names must be unique and no longer than 40 characters.');
        }
        $seenClinicSlugs[$slug] = true;
        $slotDuration = filter_var($clinicInput['slot_duration_minutes'] ?? null, FILTER_VALIDATE_INT);
        $capacity = filter_var($clinicInput['appointments_per_slot'] ?? null, FILTER_VALIDATE_INT);
        if (!in_array($slotDuration, [15, 30], true) || $capacity === false || $capacity < 1 || $capacity > 100) {
            throw new RuntimeException('Each clinic needs a 15- or 30-minute slot length and capacity from 1 to 100.');
        }
        $mapUrl = $clinicInput['map_url'] ?? '';
        if (!is_string($mapUrl)) {
            throw new RuntimeException('Clinic map links must be strings.');
        }
        $mapUrl = trim($mapUrl);
        if ($mapUrl !== '' && (filter_var($mapUrl, FILTER_VALIDATE_URL) === false || parse_url($mapUrl, PHP_URL_SCHEME) !== 'https')) {
            throw new RuntimeException('Clinic map links must use HTTPS or be left blank.');
        }
        $clinics[] = [
            'slug' => $slug,
            'name' => provision_required_string($clinicInput, 'name', 120),
            'address' => provision_required_string($clinicInput, 'address', 255),
            'phone' => provision_required_string($clinicInput, 'phone', 32),
            'map_url' => $mapUrl,
            'slot_duration' => $slotDuration,
            'capacity' => $capacity,
            'schedules' => provision_schedule($clinicInput['schedules'] ?? []),
        ];
    }

    $profileCheck = $db->prepare('SELECT user_id FROM profiles WHERE user_id IN (?, ?)');
    $profileCheck->execute([$actorId, $ownerId]);
    $availableUsers = array_column($profileCheck->fetchAll(), 'user_id');
    if (!in_array($actorId, $availableUsers, true) || !in_array($ownerId, $availableUsers, true)) {
        throw new RuntimeException('Both provisioned_by_user_id and owner_user_id must belong to existing profiles.user_id values.');
    }
    $tenantExists = $db->prepare('SELECT 1 FROM tenants WHERE slug = ? LIMIT 1');
    $tenantExists->execute([$tenantSlug]);
    if ($tenantExists->fetchColumn()) {
        throw new RuntimeException("Tenant '{$tenantSlug}' already exists. This tool creates new workspaces only; it will not merge or overwrite data.");
    }
    $siteExists = $db->prepare('SELECT 1 FROM tenant_public_sites WHERE path_slug = ? LIMIT 1');
    $siteExists->execute([$pathSlug]);
    if ($siteExists->fetchColumn()) {
        throw new RuntimeException("Public path '{$pathSlug}' is already assigned.");
    }

    $tenantId = provision_uuid();
    $db->beginTransaction();
    try {
        $db->prepare('INSERT INTO tenants (id, slug, name) VALUES (?, ?, ?)')
            ->execute([$tenantId, $tenantSlug, $tenantName]);
        $db->prepare("INSERT INTO tenant_memberships (tenant_id, user_id, role) VALUES (?, ?, 'owner')")
            ->execute([$tenantId, $ownerId]);
        $db->prepare(
            'INSERT INTO tenant_public_sites (tenant_id, path_slug, template_key, public_profile, is_published)
             VALUES (?, ?, ?, ?, 1)'
        )->execute([$tenantId, $pathSlug, $templateKey, json_encode($publicProfile, JSON_THROW_ON_ERROR)]);
        $clinicInsert = $db->prepare(
            'INSERT INTO clinics
             (tenant_id, slug, name, address, phone, map_url, slot_duration_minutes, appointments_per_slot)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $scheduleInsert = $db->prepare(
            'INSERT INTO clinic_schedules
             (tenant_id, clinic_id, day_of_week, session_number, opens_at, closes_at, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        foreach ($clinics as $clinic) {
            $clinicInsert->execute([
                $tenantId,
                $clinic['slug'],
                $clinic['name'],
                $clinic['address'],
                $clinic['phone'],
                $clinic['map_url'],
                $clinic['slot_duration'],
                $clinic['capacity'],
            ]);
            $clinicId = (string)$db->lastInsertId();
            foreach ($clinic['schedules'] as [$day, $session, $opens, $closes, $active]) {
                $scheduleInsert->execute([$tenantId, $clinicId, $day, $session, $opens, $closes, $active]);
            }
        }
        $audit = $db->prepare(
            "INSERT INTO tenant_audit_logs
             (tenant_id, actor_id, action, resource_type, resource_id, changed_fields, request_method)
             VALUES (?, ?, 'tenant.created', 'tenant', ?, ?, 'CLI')"
        );
        $audit->execute([
            $tenantId,
            $actorId,
            $tenantId,
            json_encode(['name', 'slug', 'public_site', 'clinics', 'owner'], JSON_THROW_ON_ERROR),
        ]);
        $db->commit();
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $error;
    }

    fwrite(STDOUT, "Created tenant {$tenantSlug} with public path /{$pathSlug}/ and " . count($clinics) . " clinic location(s).\n");
    fwrite(STDOUT, "Owner membership and tenant audit entry were created. Tenant ID: {$tenantId}\n");
} catch (Throwable $error) {
    fwrite(STDERR, 'Clinic provisioning failed: ' . $error->getMessage() . PHP_EOL);
    exit(1);
}
