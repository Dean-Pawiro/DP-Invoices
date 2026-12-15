<?php
declare(strict_types=1);

final class ApiException extends RuntimeException
{
    public function __construct(
        public readonly int $status,
        string $message,
        public readonly array $details = []
    ) {
        parent::__construct($message);
    }
}

function jsonResponse(array|object $body, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function isHttps(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
}

/** Headers for every API response. The invoice preview replaces the CSP with its own. */
function sendSecurityHeaders(): void
{
    header_remove('X-Powered-By');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: same-origin');
    header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");
}

function fail(int $status, string $message, array $details = []): never
{
    throw new ApiException($status, $message, $details);
}

function requireMethod(string ...$allowed): string
{
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    if (!in_array($method, $allowed, true)) {
        header('Allow: ' . implode(', ', $allowed));
        fail(405, 'Method not allowed');
    }
    return $method;
}

function requestJson(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || $raw === '') {
        return [];
    }
    try {
        $data = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        fail(400, 'Invalid JSON body');
    }
    if (!is_array($data)) {
        fail(400, 'JSON body must be an object');
    }
    return $data;
}

function requiredString(array $data, string $key, int $maxLength = 10000): string
{
    $value = $data[$key] ?? null;
    if (!is_string($value) || trim($value) === '' || mbLength($value) > $maxLength) {
        fail(400, ucfirst(str_replace('_', ' ', $key)) . ' is required');
    }
    return trim($value);
}

function optionalString(array $data, string $key, int $maxLength = 10000): ?string
{
    if (!array_key_exists($key, $data) || $data[$key] === null) {
        return null;
    }
    if (!is_string($data[$key]) || mbLength($data[$key]) > $maxLength) {
        fail(400, ucfirst(str_replace('_', ' ', $key)) . ' must be text');
    }
    return $data[$key];
}

function booleanValue(mixed $value, string $label): bool
{
    if (is_bool($value)) {
        return $value;
    }
    if ($value === 1 || $value === '1' || $value === 'true') {
        return true;
    }
    if ($value === 0 || $value === '0' || $value === 'false') {
        return false;
    }
    fail(400, "$label must be a boolean");
}

function mbLength(string $value): int
{
    return function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
}

function positiveId(mixed $value, string $label = 'ID'): int
{
    $id = filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if ($id === false) {
        fail(400, "Invalid $label");
    }
    return $id;
}

function responseCsv(string $filename, array $headers, array $rows): never
{
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="' . str_replace('"', '', $filename) . '"');
    header('Cache-Control: no-store');
    $output = fopen('php://output', 'wb');
    if ($output === false) {
        throw new RuntimeException('Unable to open CSV response stream');
    }
    if (fwrite($output, "\xEF\xBB\xBF") === false
        || fputcsv($output, $headers, ',', '"', '', "\r\n") === false) {
        throw new RuntimeException('Unable to write CSV response');
    }
    foreach ($rows as $row) {
        $written = fputcsv($output, array_map(static function (mixed $value): mixed {
            if (is_string($value) && preg_match('/^[\x00-\x20]*[=+\-@]/', $value)) {
                return "'" . $value;
            }
            return $value;
        }, $row), ',', '"', '', "\r\n");
        if ($written === false) {
            throw new RuntimeException('Unable to write CSV row');
        }
    }
    fclose($output);
    exit;
}

function htmlEscape(mixed $value): string
{
    return htmlspecialchars((string)($value ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function ensureSameOriginForMutation(): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin === '') {
        return;
    }
    $originHost = parse_url($origin, PHP_URL_HOST);
    $originScheme = parse_url($origin, PHP_URL_SCHEME);
    $originPort = parse_url($origin, PHP_URL_PORT);
    $requestScheme = isHttps() ? 'https' : 'http';
    $request = parse_url('//' . ($_SERVER['HTTP_HOST'] ?? ''));
    $requestHost = $request['host'] ?? null;
    $requestPort = $request['port'] ?? null;
    $originPort ??= $originScheme === 'https' ? 443 : 80;
    $requestPort ??= $requestScheme === 'https' ? 443 : 80;
    $sameOrigin = is_string($originHost)
        && is_string($requestHost)
        && is_string($originScheme)
        && strcasecmp($originHost, $requestHost) === 0
        && $originScheme === $requestScheme
        && $originPort === $requestPort;
    $localDevProxy = is_string($originHost)
        && is_string($requestHost)
        && strcasecmp($originHost, $requestHost) === 0
        && in_array(strtolower($originHost), ['localhost', '127.0.0.1', '::1'], true)
        && $originScheme === 'http'
        && $requestScheme === 'http';
    if (!$sameOrigin && !$localDevProxy) {
        fail(403, 'Cross-origin request rejected');
    }
}
