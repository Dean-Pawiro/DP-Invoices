<?php
declare(strict_types=1);

require_once __DIR__ . '/auth.php';

function newPasswordHash(mixed $password, string $label = 'Password'): string
{
    if (!is_string($password) || strlen($password) < 8) {
        fail(400, "$label must be at least 8 characters");
    }
    return password_hash($password, PASSWORD_DEFAULT);
}

function loginUser(array $data): never
{
    requireMethod('POST');
    ensureSameOriginForMutation();
    $username = requiredString($data, 'username', 191);
    $password = $data['password'] ?? null;
    if (!is_string($password) || $password === '') {
        fail(400, 'Password is required');
    }
    $key = loginThrottleKey($username);
    $ipKey = loginIpThrottleKey();
    $config = $GLOBALS['app_config'];
    $retryAfter = max(
        loginThrottleStatus($key, $config['login_attempt_limit']),
        loginThrottleStatus($ipKey, $config['login_ip_attempt_limit'])
    );
    if ($retryAfter > 0) {
        header('Retry-After: ' . $retryAfter);
        fail(429, 'Too many login attempts. Try again later.');
    }
    $statement = database()->prepare(
        'SELECT id, username, password_hash, role, must_change_password FROM users WHERE username = ?'
    );
    $statement->execute([$username]);
    $user = $statement->fetch();
    // Hashing for unknown usernames too keeps the response time from revealing which ones exist.
    $passwordMatches = $user
        ? password_verify($password, $user['password_hash'])
        : password_hash($password, PASSWORD_DEFAULT) === '';
    if (!$passwordMatches) {
        recordFailedLogin($key);
        recordFailedLogin($ipKey);
        fail(401, 'Invalid credentials');
    }
    clearFailedLogins($key);
    if (password_needs_rehash($user['password_hash'], PASSWORD_DEFAULT)) {
        $user['password_hash'] = password_hash($password, PASSWORD_DEFAULT);
        database()->prepare('UPDATE users SET password_hash = ? WHERE id = ?')
            ->execute([$user['password_hash'], $user['id']]);
    }
    beginUserSession((int)$user['id'], $user['password_hash']);
    jsonResponse([
        'success' => true,
        'userId' => (int)$user['id'],
        'mustChangePassword' => (bool)$user['must_change_password'],
    ]);
}

function logoutUser(): never
{
    requireMethod('POST');
    ensureSameOriginForMutation();
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', [
            'expires' => time() - 42000,
            'path' => $params['path'],
            'domain' => $params['domain'],
            'secure' => $params['secure'],
            'httponly' => $params['httponly'],
            'samesite' => $params['samesite'] ?? 'Lax',
        ]);
    }
    if (!session_destroy()) {
        throw new RuntimeException('Unable to destroy session');
    }
    jsonResponse(['success' => true]);
}

function currentUserResponse(): never
{
    requireMethod('GET');
    $user = requireAuth(true);
    jsonResponse(['user' => $user]);
}

function updateCurrentUser(array $data): never
{
    requireMethod('POST');
    ensureSameOriginForMutation();
    $user = requireAuth(true);
    $username = requiredString($data, 'username', 191);
    $currentPassword = $data['password'] ?? null;
    $newPassword = $data['newPassword'] ?? '';
    if (!is_string($currentPassword) || $currentPassword === '') {
        fail(400, 'Current password is required');
    }
    if (!is_string($newPassword)) {
        fail(400, 'New password must be text');
    }
    if ($user['must_change_password'] && $newPassword === '') {
        fail(400, 'You must set a new password before continuing');
    }
    if ($newPassword !== '' && $newPassword === $currentPassword) {
        fail(400, 'New password must be different from the current password');
    }
    $statement = database()->prepare('SELECT password_hash FROM users WHERE id = ?');
    $statement->execute([$user['id']]);
    $hash = $statement->fetchColumn();
    if (!is_string($hash) || !password_verify($currentPassword, $hash)) {
        fail(401, 'Current password is incorrect');
    }

    $connection = database();
    $duplicate = $connection->prepare('SELECT id FROM users WHERE username = ? AND id != ?');
    $duplicate->execute([$username, $user['id']]);
    if ($duplicate->fetchColumn()) {
        fail(409, 'Username already exists');
    }
    if ($newPassword !== '') {
        $updatedHash = newPasswordHash($newPassword, 'New password');
        $update = $connection->prepare(
            'UPDATE users SET username = ?, password_hash = ?, must_change_password = 0 WHERE id = ?'
        );
        $update->execute([$username, $updatedHash, $user['id']]);
        // Every other session of this user is now signed out.
        beginUserSession($user['id'], $updatedHash);
    } else {
        $update = $connection->prepare('UPDATE users SET username = ? WHERE id = ?');
        $update->execute([$username, $user['id']]);
    }
    jsonResponse(['success' => true]);
}

function listUsers(): never
{
    requireMethod('GET');
    requireAdmin();
    $statement = database()->prepare(
        'SELECT id, username, role, must_change_password, created_at FROM users ORDER BY id'
    );
    $statement->execute();
    jsonResponse($statement->fetchAll());
}

function createUser(array $data): never
{
    requireMethod('POST');
    ensureSameOriginForMutation();
    requireAdmin();
    $username = requiredString($data, 'username', 191);
    $hash = newPasswordHash($data['password'] ?? null);
    try {
        $statement = database()->prepare(
            "INSERT INTO users (username, password_hash, role, must_change_password)
             VALUES (?, ?, 'user', 1)"
        );
        $statement->execute([$username, $hash]);
    } catch (PDOException $error) {
        if ($error->getCode() === '23000') {
            fail(409, 'Username already exists');
        }
        throw $error;
    }
    jsonResponse(['success' => true, 'userId' => (int)database()->lastInsertId()], 201);
}

/** Admin sets a temporary password. The user is signed out everywhere and must choose a new one. */
function resetUserPassword(int $userId, array $data): never
{
    requireMethod('POST');
    $admin = requireAdmin();
    if ($userId === $admin['id']) {
        fail(400, 'Change your own password under Settings');
    }
    $hash = newPasswordHash($data['password'] ?? null);
    $exists = database()->prepare('SELECT id FROM users WHERE id = ?');
    $exists->execute([$userId]);
    if (!$exists->fetchColumn()) {
        fail(404, 'User not found');
    }
    database()->prepare('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?')
        ->execute([$hash, $userId]);
    jsonResponse(['success' => true]);
}
