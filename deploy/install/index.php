<?php
declare(strict_types=1);

// One-time browser installer. Delete this folder after use.
$apiDir = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'api';
$localConfig = $apiDir . DIRECTORY_SEPARATOR . 'config.local.php';
$schemaFile = __DIR__ . DIRECTORY_SEPARATOR . 'schema.sql';

function h(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES, 'UTF-8');
}

function page(string $body): never
{
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        . '<title>DP Invoices installer</title><style>'
        . 'body{font-family:system-ui,sans-serif;background:#0b1120;color:#e2e8f0;margin:0;padding:2rem}'
        . 'main{max-width:30rem;margin:auto;background:#111827;border:1px solid #1f2937;border-radius:12px;padding:1.5rem}'
        . 'label{display:block;margin:.8rem 0 .2rem;font-size:.9rem}input{width:100%;box-sizing:border-box;padding:.55rem;border-radius:8px;border:1px solid #374151;background:#0b1120;color:#fff}'
        . 'button{margin-top:1.2rem;padding:.6rem 1rem;border:0;border-radius:8px;background:#2563eb;color:#fff;font-weight:600;cursor:pointer}'
        . '.err{background:#7f1d1d;padding:.7rem;border-radius:8px;margin-bottom:1rem}.ok{background:#14532d;padding:.7rem;border-radius:8px}'
        . '</style></head><body><main><h1>DP Invoices installer</h1>' . $body . '</main></body></html>';
    exit;
}

if (is_file($localConfig)) {
    http_response_code(403);
    page('<div class="err">DP Invoices is already installed. Delete the <code>install</code> folder from your server.</div>');
}
if (!is_file($schemaFile)) {
    http_response_code(500);
    page('<div class="err">schema.sql is missing from the install folder.</div>');
}

$values = ['host' => 'localhost', 'port' => '3306', 'name' => '', 'user' => '', 'admin' => 'admin'];
$error = '';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    foreach (['host', 'port', 'name', 'user', 'admin'] as $key) {
        $values[$key] = trim((string)($_POST[$key] ?? ''));
    }
    $dbPassword = (string)($_POST['password'] ?? '');
    $adminPassword = (string)($_POST['admin_password'] ?? '');

    try {
        if ($values['name'] === '' || $values['user'] === '' || $values['admin'] === '') {
            throw new RuntimeException('Database name, database user and admin username are required.');
        }
        if (strlen($adminPassword) < 8) {
            throw new RuntimeException('The admin password must be at least 8 characters.');
        }
        if (!is_writable($apiDir)) {
            throw new RuntimeException('The api folder is not writable, so config.local.php cannot be created.');
        }

        $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $values['host'], (int)$values['port'], $values['name']);
        try {
            $pdo = new PDO($dsn, $values['user'], $dbPassword, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        } catch (PDOException) {
            throw new RuntimeException('Could not connect to the database. Check the host, name, user and password.');
        }

        $existing = $pdo->query("SHOW TABLES LIKE 'users'")->fetchColumn();
        if ($existing && (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn() > 0) {
            throw new RuntimeException('This database already contains users. Refusing to overwrite it.');
        }

        foreach (preg_split('/;\s*[\r\n]+/', (string)file_get_contents($schemaFile)) as $statement) {
            $statement = trim($statement);
            if ($statement !== '') {
                $pdo->exec($statement);
            }
        }

        $hash = password_hash($adminPassword, PASSWORD_DEFAULT);
        $pdo->prepare("INSERT INTO users (username, password_hash, role, must_change_password) VALUES (?, ?, 'admin', 0)")
            ->execute([$values['admin'], $hash]);

        $config = [
            'database' => [
                'host' => $values['host'],
                'port' => $values['port'],
                'name' => $values['name'],
                'user' => $values['user'],
                'password' => $dbPassword,
            ],
            'app_secret' => bin2hex(random_bytes(32)),
            'debug' => false,
        ];
        $written = file_put_contents($localConfig, "<?php\nreturn " . var_export($config, true) . ";\n", LOCK_EX);
        if ($written === false) {
            throw new RuntimeException('Could not write api/config.local.php.');
        }
        @chmod($localConfig, 0640);

        page('<div class="ok"><p><strong>Installed.</strong> Admin user <code>' . h($values['admin']) . '</code> was created.</p>'
            . '<p>Now delete the <code>install</code> folder from your server, then <a href="../">open the app</a>.</p></div>');
    } catch (Throwable $e) {
        $error = $e instanceof RuntimeException ? $e->getMessage() : 'Installation failed. Check the database settings.';
    }
}

$form = '<form method="post" autocomplete="off">'
    . ($error !== '' ? '<div class="err">' . h($error) . '</div>' : '')
    . '<label>Database host<input name="host" value="' . h($values['host']) . '" required></label>'
    . '<label>Port<input name="port" value="' . h($values['port']) . '" required></label>'
    . '<label>Database name<input name="name" value="' . h($values['name']) . '" required></label>'
    . '<label>Database user<input name="user" value="' . h($values['user']) . '" required></label>'
    . '<label>Database password<input name="password" type="password"></label>'
    . '<hr style="border-color:#1f2937;margin:1.2rem 0">'
    . '<label>Admin username<input name="admin" value="' . h($values['admin']) . '" required></label>'
    . '<label>Admin password (min. 8 characters)<input name="admin_password" type="password" minlength="8" required></label>'
    . '<button type="submit">Install</button></form>';
page($form);
