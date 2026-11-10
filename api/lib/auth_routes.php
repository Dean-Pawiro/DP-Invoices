<?php
declare(strict_types=1);

require_once __DIR__ . '/auth.php';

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
    $retryAfter = loginThrottleStatus($key);
    if ($retryAfter > 0) {
        header('Retry-After: ' . $retryAfter);
        fail(429, 'Too many login attempts. Try again later.');
    }
    $statement = database()->prepare(
        'SELECT id, username, password_hash, role, must_change_password FROM users WHERE username = ?'
    );
    $statement->execute([$username]);
    $user = $statement->fetch();
    if (!$user || !password_verify($password, $user['password_hash'])) {
        recordFailedLogin($key);
        fail(401, 'Invalid credentials');
    }
    clearFailedLogins($key);
    if (!session_regenerate_id(true)) {
        throw new RuntimeException('Unable to regenerate session ID');
    }
    $_SESSION['user_id'] = (int)$user['id'];
    $_SESSION['user'] = [
        'id' => (int)$user['id'],
        'username' => $user['username'],
        'role' => $user['role'],
        'must_change_password' => (bool)$user['must_change_password'],
    ];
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
    if ($newPassword !== '' && strlen($newPassword) < 8) {
        fail(400, 'New password must be at least 8 characters');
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
        $updatedHash = password_hash($newPassword, PASSWORD_DEFAULT);
        if ($updatedHash === false) {
            throw new RuntimeException('Unable to hash new password');
        }
        $update = $connection->prepare(
            'UPDATE users SET username = ?, password_hash = ?, must_change_password = 0 WHERE id = ?'
        );
        $update->execute([$username, $updatedHash, $user['id']]);
    } else {
        $update = $connection->prepare('UPDATE users SET username = ? WHERE id = ?');
        $update->execute([$username, $user['id']]);
    }
    $_SESSION['user']['username'] = $username;
    $_SESSION['user']['must_change_password'] = false;
    if ($newPassword !== '' && !session_regenerate_id(true)) {
        throw new RuntimeException('Account updated, but session ID could not be regenerated');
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
    $password = $data['password'] ?? null;
    if (!is_string($password) || strlen($password) < 8) {
        fail(400, 'Password must be at least 8 characters');
    }
    $hash = password_hash($password, PASSWORD_DEFAULT);
    if ($hash === false) {
        throw new RuntimeException('Unable to hash password');
    }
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
