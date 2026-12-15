<?php
declare(strict_types=1);

$GLOBALS['app_config'] = [
    'app_secret' => str_repeat('t', 40),
    'login_window_seconds' => 900,
];
$_SERVER['REMOTE_ADDR'] = '127.0.0.1';

require_once __DIR__ . '/../lib/auth.php';

$key = loginThrottleKey('phase3-test-user');
clearFailedLogins($key);
try {
    if (loginThrottleStatus($key, 5) !== 0) {
        throw new RuntimeException('New login key should not be throttled');
    }
    for ($attempt = 0; $attempt < 5; $attempt++) {
        recordFailedLogin($key);
    }
    if (loginThrottleStatus($key, 5) < 1) {
        throw new RuntimeException('Five failed attempts should activate throttling');
    }
    clearFailedLogins($key);
    if (loginThrottleStatus($key, 5) !== 0) {
        throw new RuntimeException('Successful login should clear throttling');
    }
    if (loginIpThrottleKey() === loginThrottleKey('ip')) {
        throw new RuntimeException('IP and username keys must not collide');
    }
    if (passwordFingerprint('old-hash') === passwordFingerprint('new-hash')) {
        throw new RuntimeException('A changed password must change the session fingerprint');
    }
    echo "Authentication helpers passed.\n";
} finally {
    clearFailedLogins($key);
    $path = loginThrottlePath();
    if (is_file($path) && !unlink($path)) {
        throw new RuntimeException('Unable to clean login-throttle test file');
    }
}
