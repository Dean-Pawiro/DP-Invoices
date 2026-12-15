<?php
declare(strict_types=1);

require_once __DIR__ . '/database.php';
require_once __DIR__ . '/http.php';

function startAppSession(): void
{
    $config = $GLOBALS['app_config'];
    $secret = $config['app_secret'] ?? '';
    if (!is_string($secret) || strlen($secret) < 32 || str_starts_with($secret, 'replace-with-')) {
        throw new RuntimeException('Set APP_SECRET to a random value of at least 32 characters before starting the API');
    }

    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    session_name($config['session_name']);
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.cookie_httponly', '1');
    ini_set('session.cookie_samesite', 'Lax');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => isHttps(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    if (!session_start()) {
        throw new RuntimeException('Unable to start session');
    }
}

/** Changes whenever the password does, so old sessions stop matching. */
function passwordFingerprint(string $passwordHash): string
{
    return hash_hmac('sha256', $passwordHash, $GLOBALS['app_config']['app_secret']);
}

function beginUserSession(int $userId, string $passwordHash): void
{
    if (!session_regenerate_id(true)) {
        throw new RuntimeException('Unable to regenerate session ID');
    }
    $_SESSION = [
        'user_id' => $userId,
        'password_fingerprint' => passwordFingerprint($passwordHash),
        'last_seen' => time(),
    ];
}

/** Reads the user from the database on every request, so role and password changes apply at once. */
function currentUser(): ?array
{
    $userId = $_SESSION['user_id'] ?? null;
    if (!$userId) {
        return null;
    }
    $idle = time() - (int)($_SESSION['last_seen'] ?? 0);
    if ($idle > $GLOBALS['app_config']['session_idle_seconds']) {
        $_SESSION = [];
        return null;
    }

    $statement = database()->prepare(
        'SELECT id, username, role, must_change_password, password_hash FROM users WHERE id = ?'
    );
    $statement->execute([(int)$userId]);
    $user = $statement->fetch();
    if (!$user || !hash_equals(
        passwordFingerprint($user['password_hash']),
        (string)($_SESSION['password_fingerprint'] ?? '')
    )) {
        $_SESSION = [];
        return null;
    }
    $_SESSION['last_seen'] = time();
    return [
        'id' => (int)$user['id'],
        'username' => $user['username'],
        'role' => $user['role'],
        'must_change_password' => (bool)$user['must_change_password'],
    ];
}

function requireAuth(bool $allowPasswordChange = false): array
{
    $user = currentUser();
    if ($user === null) {
        fail(401, 'Not authenticated');
    }
    if (!$allowPasswordChange && $user['must_change_password']) {
        fail(403, 'Password change required');
    }
    return $user;
}

function requireAdmin(): array
{
    $user = requireAuth();
    if ($user['role'] !== 'admin') {
        fail(403, 'Administrator access required');
    }
    return $user;
}

function loginThrottlePath(): string
{
    return rtrim(sys_get_temp_dir(), DIRECTORY_SEPARATOR)
        . DIRECTORY_SEPARATOR
        . 'dp-invoices-login-throttle-'
        . hash('sha256', dirname(__DIR__, 2))
        . '.json';
}

function withLoginThrottle(callable $callback): mixed
{
    $path = loginThrottlePath();
    $handle = fopen($path, 'c+');
    if ($handle === false) {
        throw new RuntimeException('Unable to open login-throttle storage');
    }
    try {
        if (DIRECTORY_SEPARATOR !== '\\' && !chmod($path, 0600)) {
            throw new RuntimeException('Unable to secure login-throttle storage permissions');
        }
        if (!flock($handle, LOCK_EX)) {
            throw new RuntimeException('Unable to lock login-throttle storage');
        }
        rewind($handle);
        $contents = stream_get_contents($handle);
        if ($contents === false) {
            throw new RuntimeException('Unable to read login-throttle storage');
        }
        if ($contents === '') {
            $data = [];
        } else {
            try {
                $data = json_decode($contents, true, 512, JSON_THROW_ON_ERROR);
            } catch (JsonException $error) {
                throw new RuntimeException('Login-throttle storage is invalid', 0, $error);
            }
            if (!is_array($data)) {
                throw new RuntimeException('Login-throttle storage has an invalid shape');
            }
        }
        $result = $callback($data);
        rewind($handle);
        if (!ftruncate($handle, 0) || fwrite($handle, json_encode($data, JSON_THROW_ON_ERROR)) === false) {
            throw new RuntimeException('Unable to save login-throttle state');
        }
        fflush($handle);
        flock($handle, LOCK_UN);
        return $result;
    } finally {
        fclose($handle);
    }
}

function loginThrottleKey(string $username): string
{
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    return hash_hmac('sha256', strtolower($username) . '|' . $ip, $GLOBALS['app_config']['app_secret']);
}

function loginIpThrottleKey(): string
{
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    // A separate HMAC key, so no username can produce the same value.
    return hash_hmac('sha256', $ip, $GLOBALS['app_config']['app_secret'] . '|ip');
}

/** Returns the seconds to wait, or 0 when another attempt is allowed. */
function loginThrottleStatus(string $key, int $limit): int
{
    return withLoginThrottle(static function (array &$data) use ($key, $limit): int {
        $now = time();
        foreach ($data as $storedKey => $entry) {
            if (!is_array($entry)
                || $now - (int)($entry['started_at'] ?? 0) >= $GLOBALS['app_config']['login_window_seconds']) {
                unset($data[$storedKey]);
            }
        }
        $entry = $data[$key] ?? null;
        if (!is_array($entry)) {
            return 0;
        }
        if ((int)($entry['attempts'] ?? 0) >= $limit) {
            return max(1, $GLOBALS['app_config']['login_window_seconds'] - ($now - (int)$entry['started_at']));
        }
        return 0;
    });
}

function recordFailedLogin(string $key): void
{
    withLoginThrottle(static function (array &$data) use ($key): void {
        $now = time();
        $entry = $data[$key] ?? null;
        if (!is_array($entry) || $now - (int)($entry['started_at'] ?? 0) >= $GLOBALS['app_config']['login_window_seconds']) {
            $data[$key] = ['attempts' => 1, 'started_at' => $now];
            return;
        }
        $data[$key]['attempts'] = (int)$entry['attempts'] + 1;
    });
}

function clearFailedLogins(string $key): void
{
    withLoginThrottle(static function (array &$data) use ($key): void {
        unset($data[$key]);
    });
}
