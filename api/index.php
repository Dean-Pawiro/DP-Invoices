<?php
declare(strict_types=1);

$GLOBALS['app_config'] = require __DIR__ . '/config.php';
require_once __DIR__ . '/lib/http.php';
require_once __DIR__ . '/lib/database.php';
require_once __DIR__ . '/lib/auth.php';
require_once __DIR__ . '/lib/auth_routes.php';
require_once __DIR__ . '/lib/clients.php';
require_once __DIR__ . '/lib/company.php';
require_once __DIR__ . '/lib/invoices.php';
require_once __DIR__ . '/lib/invoice_render.php';
require_once __DIR__ . '/lib/rates.php';
require_once __DIR__ . '/lib/database_admin.php';

set_error_handler(static function (int $severity, string $message, string $file, int $line): bool {
    if (!(error_reporting() & $severity)) {
        return false;
    }
    throw new ErrorException($message, 0, $severity, $file, $line);
});

function apiPath(): string
{
    $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
    if (!is_string($path)) {
        fail(400, 'Invalid request path');
    }
    if (str_starts_with($path, '/api/')) {
        $path = substr($path, 4);
    } elseif ($path === '/api') {
        $path = '/';
    } elseif (str_starts_with($path, '/api.php/')) {
        $path = substr($path, 8);
    } elseif ($path === '/index.php') {
        $path = '/';
    } elseif (str_starts_with($path, '/index.php/')) {
        $path = substr($path, 10);
    }
    $path = '/' . trim($path, '/');
    return $path === '/' ? '/' : rtrim($path, '/');
}

function dispatchApi(): never
{
    sendSecurityHeaders();
    startAppSession();
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    if (in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true)) {
        ensureSameOriginForMutation();
    }
    $path = apiPath();

    if ($path === '/health' && $method === 'GET') {
        jsonResponse(['status' => 'ok']);
    }
    if ($path === '/auth/login') {
        loginUser(requestJson());
    }
    if ($path === '/auth/logout') {
        logoutUser();
    }
    if ($path === '/auth/me') {
        currentUserResponse();
    }
    if ($path === '/auth/update') {
        updateCurrentUser(requestJson());
    }
    if ($path === '/auth/register' && $method === 'POST') {
        fail(403, 'Registration is disabled; ask an administrator to create an account');
    }
    if ($path === '/auth/users') {
        if ($method === 'GET') {
            listUsers();
        }
        if ($method === 'POST') {
            createUser(requestJson());
        }
        requireMethod('GET', 'POST');
    }
    if (preg_match('#^/auth/users/(\d+)/reset-password$#', $path, $match)) {
        resetUserPassword(positiveId($match[1], 'user ID'), requestJson());
    }

    if (str_starts_with($path, '/clients')) {
        $user = requireAuth();
        $userId = (int)$user['id'];
        if ($path === '/clients/export.csv') {
            requireMethod('GET');
            exportClientsCsv($userId);
        }
        if ($path === '/clients') {
            if ($method === 'GET') {
                listClients($userId);
            }
            if ($method === 'POST') {
                createClient($userId, requestJson());
            }
            requireMethod('GET', 'POST');
        }
        if (preg_match('#^/clients/(\d+)$#', $path, $match)) {
            $clientId = positiveId($match[1], 'client ID');
            if ($method === 'GET') {
                jsonResponse(getClient($userId, $clientId));
            }
            if ($method === 'PUT') {
                updateClient($userId, $clientId, requestJson());
            }
            if ($method === 'DELETE') {
                deleteClient($userId, $clientId);
            }
            requireMethod('GET', 'PUT', 'DELETE');
        }
        fail(404, 'API endpoint not found');
    }

    if ($path === '/company') {
        $user = requireAuth();
        if ($method === 'GET') {
            getCompany((int)$user['id']);
        }
        if ($method === 'POST' || $method === 'PUT') {
            saveCompany((int)$user['id'], requestJson());
        }
        requireMethod('GET', 'POST', 'PUT');
    }

    if (str_starts_with($path, '/database/')) {
        $routes = [
            '/database/status' => ['GET', 'databaseStatus'],
            '/database/restart' => ['POST', 'databaseRestart'],
            '/database/export' => ['GET', 'exportDatabase'],
            '/database/import' => ['POST', 'importDatabase'],
            '/database/backups' => ['GET', 'listBackups'],
            '/database/backups/delete-all' => ['POST', 'deleteAllBackups'],
        ];
        if (isset($routes[$path])) {
            requireMethod($routes[$path][0]);
            $routes[$path][1]();
        }
        if ($path === '/database/backups/use') {
            requireMethod('POST');
            useBackup(requestJson());
        }
        fail(404, 'API endpoint not found');
    }

    if ($path === '/rates/cme') {
        requireMethod('GET');
        requireAuth();
        fetchCmeRates();
    }

    if (str_starts_with($path, '/invoices')) {
        $user = requireAuth();
        $userId = (int)$user['id'];
        if ($path === '/invoices/stats/overview') {
            requireMethod('GET');
            invoiceStats($userId);
        }
        if ($path === '/invoices/export.csv') {
            requireMethod('GET');
            exportInvoicesCsv($userId);
        }
        if ($path === '/invoices') {
            if ($method === 'GET') {
                listInvoices($userId);
            }
            if ($method === 'POST') {
                createInvoice($userId, requestJson());
            }
            requireMethod('GET', 'POST');
        }
        if (preg_match('#^/invoices/(\d+)/preview$#', $path, $match)) {
            requireMethod('GET');
            renderInvoicePreview($userId, positiveId($match[1], 'invoice ID'));
        }
        if (preg_match('#^/invoices/(\d+)/pdf/([^/]+)$#', $path, $match)) {
            requireMethod('GET');
            renderInvoicePdf($userId, positiveId($match[1], 'invoice ID'));
        }
        if (preg_match('#^/invoices/(\d+)$#', $path, $match)) {
            $invoiceId = positiveId($match[1], 'invoice ID');
            if ($method === 'GET') {
                jsonResponse(numericInvoiceFields(getOwnedInvoice($userId, $invoiceId)));
            }
            if ($method === 'PATCH') {
                patchInvoice($userId, $invoiceId, requestJson());
            }
            if ($method === 'PUT') {
                updateInvoice($userId, $invoiceId, requestJson());
            }
            if ($method === 'DELETE') {
                deleteInvoice($userId, $invoiceId);
            }
            requireMethod('GET', 'PATCH', 'PUT', 'DELETE');
        }
        fail(404, 'API endpoint not found');
    }

    fail(404, 'API endpoint not found');
}

try {
    dispatchApi();
} catch (ApiException $error) {
    if ($error->status >= 500) {
        error_log($error->getMessage());
    }
    jsonResponse(['error' => $error->getMessage()] + $error->details, $error->status);
} catch (Throwable $error) {
    error_log($error->__toString());
    $message = $GLOBALS['app_config']['debug']
        ? $error->getMessage()
        : 'Internal server error';
    jsonResponse(['error' => $message], 500);
}
