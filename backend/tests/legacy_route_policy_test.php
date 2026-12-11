<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/route_policy.php';

$cases = [
    ['clinical routes default to disabled', 'patients', [], false],
    ['legacy global switch does not enable routes', 'patients', ['enable_legacy_clinical_api' => true], false],
    ['wildcard does not enable routes', 'patients', ['enabled_legacy_actions' => ['*']], false],
    ['one explicitly enabled action is allowed', 'reports', ['enabled_legacy_actions' => ['reports']], true],
    ['other actions stay disabled', 'patients', ['enabled_legacy_actions' => ['reports']], false],
    ['malformed allowlist denies access', 'reports', ['enabled_legacy_actions' => ['reports', 1]], false],
    ['associative allowlist denies access', 'reports', ['enabled_legacy_actions' => ['reports' => true]], false],
];

$failures = [];
foreach ($cases as [$name, $action, $config, $expected]) {
    $actual = pc_legacy_action_enabled($action, $config);
    if ($actual !== $expected) {
        $failures[] = $name;
    }
}

if ($failures !== []) {
    fwrite(STDERR, "Failed route policy tests:\n- " . implode("\n- ", $failures) . "\n");
    exit(1);
}

echo 'All ' . count($cases) . " route policy tests passed.\n";
