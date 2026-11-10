<?php
declare(strict_types=1);

// Copy to config.local.php and fill in the values from hPanel (or let /install create it).
return [
    'database' => [
        'host' => 'localhost',
        'port' => '3306',
        'name' => 'u123456789_dp_invoices',
        'user' => 'u123456789_dpuser',
        'password' => 'your-database-password',
    ],
    // At least 32 random characters.
    'app_secret' => 'change-me-to-a-long-random-string',
    'debug' => false,
];
