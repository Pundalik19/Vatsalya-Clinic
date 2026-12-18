<?php
declare(strict_types=1);

return [
    'database' => [
        'host' => 'YOUR_MYSQL_HOST',
        'name' => 'YOUR_DATABASE_NAME',
        'user' => 'YOUR_DATABASE_USER',
        'password' => 'REPLACE_WITH_DATABASE_PASSWORD',
        'charset' => 'utf8mb4',
    ],
    'app_key' => 'REPLACE_WITH_AT_LEAST_32_RANDOM_CHARACTERS',
    'api_base_url' => 'https://api.your-domain.example/index.php',
    'allowed_origins' => [
        'https://your-domain.example',
    ],
    'enabled_legacy_actions' => [],
    'allow_user_tenant_creation' => false,
    'upload_directory' => __DIR__ . '/../private_uploads',
];
