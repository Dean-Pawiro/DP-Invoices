<?php
declare(strict_types=1);

// Deployment settings live in config.local.php (written by /install or edited by hand).
$local = is_file(__DIR__ . '/config.local.php') ? require __DIR__ . '/config.local.php' : [];

return array_replace_recursive([
    'database' => [
        'host' => getenv('DB_HOST') ?: 'localhost',
        'port' => getenv('DB_PORT') ?: '3306',
        'name' => getenv('DB_NAME') ?: 'dp_invoices',
        'user' => getenv('DB_USER') ?: 'root',
        'password' => getenv('DB_PASSWORD') ?: '',
        'charset' => 'utf8mb4',
    ],
    'backup_dir' => getenv('BACKUP_DIR') ?: dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'backups',
    'app_secret' => getenv('APP_SECRET') ?: 'replace-with-a-random-secret-of-at-least-32-characters',
    'debug' => filter_var(getenv('APP_DEBUG') ?: '0', FILTER_VALIDATE_BOOLEAN),
    'session_name' => 'dp_invoices_session',
    'login_attempt_limit' => 5,
    // Failed logins allowed from one IP address across all usernames.
    'login_ip_attempt_limit' => 20,
    'login_window_seconds' => 900,
    // Signed-in users are logged out after this long without a request.
    'session_idle_seconds' => 28800,
], is_array($local) ? $local : []);
