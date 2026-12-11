<?php

return [
    'database' => [
        'host' => 'localhost',
        'name' => 'YOUR_VATSALYA_DATABASE',
        'user' => 'YOUR_DATABASE_USER',
        'password' => 'REPLACE_WITH_DATABASE_PASSWORD',
        'charset' => 'utf8mb4',
    ],
    'app_key' => 'REPLACE_WITH_AT_LEAST_32_RANDOM_CHARACTERS',
    'partner_api_key' => 'REPLACE_WITH_A_RANDOM_SECRET_OF_AT_LEAST_32_CHARACTERS',
    'api_base_url' => 'https://api.your-domain.example/api/index.php',
    'medipoly_api_url' => '',
    'medipoly_doctor_name' => '',
    'medipoly_callback_secret' => '',
    'enabled_legacy_actions' => [],
    'allowed_origins' => [
        'https://your-domain.example',
        'http://localhost:8081',
    ],
    'upload_directory' => dirname(__DIR__) . '/private_uploads',
    'email' => [
        'resend_api_key' => '',
        'from_address' => '',
    ],
    'reminder_cron_secret' => '',
];
