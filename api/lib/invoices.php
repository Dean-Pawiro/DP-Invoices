<?php
declare(strict_types=1);

require_once __DIR__ . '/database.php';
require_once __DIR__ . '/http.php';

const INVOICE_STATUSES = ['Unpaid', 'Advance', 'Paid', 'Canceled'];
const MAX_MONEY_CENTS = 999999999999;

function decimalToScaledInt(mixed $value, int $scale, string $label): int
{
    if (!is_string($value) && !is_int($value) && !is_float($value)) {
        fail(400, "$label must be numeric");
    }
    if (is_float($value)) {
        if (!is_finite($value)) {
            fail(400, "$label must be finite");
        }
        $value = rtrim(rtrim(sprintf('%.10F', $value), '0'), '.');
    } else {
        $value = (string)$value;
    }
    if (!preg_match('/^(0|[1-9]\d*)(?:\.(\d+))?$/', $value, $matches)) {
        fail(400, "$label must be a non-negative decimal");
    }
    $fraction = $matches[2] ?? '';
    if (strlen($fraction) > $scale) {
        fail(400, "$label supports at most $scale decimal places");
    }
    $whole = ltrim($matches[1], '0');
    $whole = $whole === '' ? '0' : $whole;
    if (strlen($whole) > 12 - $scale) {
        fail(400, "$label is outside the supported range");
    }
    $wholeValue = (int)$whole;
    $factor = 10 ** $scale;
    $fractionValue = (int)str_pad($fraction, $scale, '0');
    if ($wholeValue > intdiv(PHP_INT_MAX - $fractionValue, $factor)) {
        fail(400, "$label is outside the supported range");
    }
    return $wholeValue * $factor + $fractionValue;
}

function centsToMoney(int $cents): string
{
    return intdiv($cents, 100) . '.' . str_pad((string)($cents % 100), 2, '0', STR_PAD_LEFT);
}

function calculateInvoiceAmounts(int $totalCents, string $status): array
{
    if (!in_array($status, INVOICE_STATUSES, true)) {
        fail(400, 'Invalid invoice status');
    }
    $paidCents = match ($status) {
        'Paid' => $totalCents,
        'Advance' => intdiv($totalCents + 1, 2),
        default => 0,
    };
    return [
        'total_cents' => $totalCents,
        'paid_cents' => $paidCents,
        // Nothing is owed on a canceled invoice.
        'remaining_cents' => $status === 'Canceled' ? 0 : $totalCents - $paidCents,
        'deposit_cents' => intdiv($totalCents + 1, 2),
    ];
}

function normalizeInvoiceItems(mixed $items): array
{
    if (!is_array($items) || count($items) === 0 || count($items) > 500) {
        fail(400, 'Invoice must contain between 1 and 500 items');
    }
    $result = [];
    $subtotalCents = 0;
    foreach ($items as $position => $item) {
        if (!is_array($item)) {
            fail(400, 'Invoice items must be objects');
        }
        $quantity = decimalToScaledInt($item['quantity'] ?? 1, 4, 'Item quantity');
        $unitPriceCents = decimalToScaledInt($item['unit_price'] ?? 0, 2, 'Unit price');
        if ($quantity < 1) {
            fail(400, 'Item quantity must be greater than zero');
        }
        if ($unitPriceCents > 0 && $quantity > intdiv(PHP_INT_MAX - 5000, $unitPriceCents)) {
            fail(400, 'Invoice item total is outside the supported range');
        }
        $lineTotalCents = intdiv($quantity * $unitPriceCents + 5000, 10000);
        if ($lineTotalCents > MAX_MONEY_CENTS - $subtotalCents) {
            fail(400, 'Invoice total is outside the supported range');
        }
        $subtotalCents += $lineTotalCents;
        $result[] = [
            'position' => $position,
            'title' => optionalString($item, 'title', 1000) ?? '',
            'description' => optionalString($item, 'description'),
            'quantity' => intdiv($quantity, 10000) . '.' . str_pad((string)($quantity % 10000), 4, '0', STR_PAD_LEFT),
            'unit_price' => centsToMoney($unitPriceCents),
            'total' => centsToMoney($lineTotalCents),
        ];
    }
    return ['items' => $result, 'subtotal_cents' => $subtotalCents];
}

function generateInvoiceNumber(int $userId, string $invoiceDate): string
{
    $statement = database()->prepare(
        'SELECT COUNT(*) FROM invoices WHERE user_id = ? AND invoice_date = ?'
    );
    $statement->execute([$userId, $invoiceDate]);
    $sequence = (int)$statement->fetchColumn();
    $taken = database()->prepare('SELECT COUNT(*) FROM invoices WHERE user_id = ? AND invoice_number = ?');
    // After a deletion the count points at a number that is still in use, so move on to a free one.
    do {
        $number = 'Invoice-' . date('ymd', strtotime($invoiceDate)) . sequenceLetters($sequence++);
        $taken->execute([$userId, $number]);
    } while ((int)$taken->fetchColumn() > 0);
    return $number;
}

/** 0 => A, 25 => Z, 26 => AA. */
function sequenceLetters(int $sequence): string
{
    $letters = '';
    do {
        $letters = chr(65 + ($sequence % 26)) . $letters;
        $sequence = intdiv($sequence, 26) - 1;
    } while ($sequence >= 0);
    return $letters;
}

function assertOwnedClient(PDO $connection, int $userId, ?int $clientId): void
{
    if ($clientId === null) {
        fail(400, 'Client is required');
    }
    $statement = $connection->prepare('SELECT id FROM clients WHERE id = ? AND user_id = ?');
    $statement->execute([$clientId, $userId]);
    if (!$statement->fetchColumn()) {
        fail(400, 'Selected client was not found');
    }
}

function numericInvoiceFields(array $invoice): array
{
    if (isset($invoice['subtotal'])) {
        $invoice['subtotal'] = (float)$invoice['subtotal'];
    }
    foreach ($invoice['items'] ?? [] as $index => $item) {
        foreach (['quantity', 'unit_price', 'total'] as $field) {
            $invoice['items'][$index][$field] = (float)$item[$field];
        }
    }
    return $invoice;
}

function getOwnedInvoice(int $userId, int $invoiceId): array
{
    $statement = database()->prepare(
        'SELECT i.*, c.company_name, c.contact_person
         FROM invoices i
         LEFT JOIN clients c ON c.id = i.client_id AND c.user_id = i.user_id
         WHERE i.id = ? AND i.user_id = ?'
    );
    $statement->execute([$invoiceId, $userId]);
    $invoice = $statement->fetch();
    if (!$invoice) {
        fail(404, 'Invoice not found');
    }
    $items = database()->prepare(
        'SELECT id, invoice_id, title, description, quantity, unit_price, total
         FROM invoice_items WHERE invoice_id = ? ORDER BY position ASC'
    );
    $items->execute([$invoiceId]);
    $invoice['items'] = $items->fetchAll();
    return $invoice;
}

function listInvoices(int $userId): never
{
    $statement = database()->prepare(
        'SELECT i.*, c.company_name, c.contact_person
         FROM invoices i
         LEFT JOIN clients c ON c.id = i.client_id AND c.user_id = i.user_id
         WHERE i.user_id = ? ORDER BY i.invoice_date ASC, i.id ASC'
    );
    $statement->execute([$userId]);
    jsonResponse(array_map('numericInvoiceFields', $statement->fetchAll()));
}

function createInvoice(int $userId, array $data): never
{
    $clientId = positiveId($data['client_id'] ?? null, 'client ID');
    $normalized = normalizeInvoiceItems($data['items'] ?? []);
    $project = optionalString($data, 'project') ?? '';
    $notes = optionalString($data, 'notes') ?? '';
    $status = $data['status'] ?? 'Unpaid';
    if (!is_string($status) || !in_array($status, INVOICE_STATUSES, true)) {
        fail(400, 'Invalid invoice status');
    }
    $advanceRequired = booleanValue($data['advance_required'] ?? true, 'advance_required');

    $connection = database();
    $connection->beginTransaction();
    try {
        assertOwnedClient($connection, $userId, $clientId);
        $invoiceDate = date('Y-m-d');
        $invoiceNumber = generateInvoiceNumber($userId, $invoiceDate);
        $statement = $connection->prepare(
            'INSERT INTO invoices
             (user_id, invoice_number, client_id, project, status, invoice_date, subtotal, notes, advance_required, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))'
        );
        $statement->execute([
            $userId, $invoiceNumber, $clientId, $project, $status, $invoiceDate,
            centsToMoney($normalized['subtotal_cents']), $notes, $advanceRequired ? 1 : 0,
        ]);
        $invoiceId = (int)$connection->lastInsertId();
        insertInvoiceItems($connection, $invoiceId, $normalized['items']);
        $connection->commit();
    } catch (Throwable $error) {
        if ($connection->inTransaction()) {
            $connection->rollBack();
        }
        throw $error;
    }
    jsonResponse(['success' => true, 'invoice_number' => $invoiceNumber, 'invoice_id' => $invoiceId]);
}

function insertInvoiceItems(PDO $connection, int $invoiceId, array $items): void
{
    $statement = $connection->prepare(
        'INSERT INTO invoice_items (invoice_id, position, title, description, quantity, unit_price, total)
         VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    foreach ($items as $item) {
        $statement->execute([
            $invoiceId, $item['position'], $item['title'], $item['description'],
            $item['quantity'], $item['unit_price'], $item['total'],
        ]);
    }
}

function updateInvoice(int $userId, int $invoiceId, array $data): never
{
    $existing = getOwnedInvoice($userId, $invoiceId);
    $clientId = positiveId($data['client_id'] ?? null, 'client ID');
    $normalized = normalizeInvoiceItems($data['items'] ?? []);
    $invoiceNumber = requiredString($data, 'invoice_number', 255);
    $invoiceDate = $data['invoice_date'] ?? null;
    if (!is_string($invoiceDate) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $invoiceDate)) {
        fail(400, 'Invoice date must use YYYY-MM-DD format');
    }
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $invoiceDate);
    if (!$date || $date->format('Y-m-d') !== $invoiceDate) {
        fail(400, 'Invoice date is invalid');
    }
    $status = $data['status'] ?? 'Unpaid';
    if (!is_string($status) || !in_array($status, INVOICE_STATUSES, true)) {
        fail(400, 'Invalid invoice status');
    }
    $advanceRequired = booleanValue(
        $data['advance_required'] ?? (bool)$existing['advance_required'],
        'advance_required'
    );

    $connection = database();
    $connection->beginTransaction();
    try {
        assertOwnedClient($connection, $userId, $clientId);
        $updates = [
            'client_id = ?', 'invoice_number = ?', 'invoice_date = ?', 'project = ?',
            'status = ?', 'notes = ?', 'subtotal = ?', 'advance_required = ?',
        ];
        $params = [
            $clientId,
            $invoiceNumber,
            $invoiceDate,
            optionalString($data, 'project') ?? '',
            $status,
            optionalString($data, 'notes') ?? '',
            centsToMoney($normalized['subtotal_cents']),
            $advanceRequired ? 1 : 0,
        ];
        foreach (['created_at', 'paid_at', 'advance_paid_at'] as $timestamp) {
            if (array_key_exists($timestamp, $data)) {
                $updates[] = "$timestamp = ?";
                $params[] = nullableTimestamp($data[$timestamp], $timestamp);
            }
        }
        $params[] = $invoiceId;
        $params[] = $userId;
        $statement = $connection->prepare(
            'UPDATE invoices SET ' . implode(', ', $updates) . ' WHERE id = ? AND user_id = ?'
        );
        $statement->execute($params);
        $connection->prepare('DELETE FROM invoice_items WHERE invoice_id = ?')->execute([$invoiceId]);
        insertInvoiceItems($connection, $invoiceId, $normalized['items']);
        $connection->commit();
    } catch (Throwable $error) {
        if ($connection->inTransaction()) {
            $connection->rollBack();
        }
        throw $error;
    }
    jsonResponse(['success' => true, 'message' => 'Invoice updated successfully']);
}

function nullableTimestamp(mixed $value, string $label): ?string
{
    if ($value === null || $value === '') {
        return null;
    }
    if (!is_string($value)) {
        fail(400, "$label must be a timestamp");
    }
    if (!preg_match(
        '/^\d{4}-\d{2}-\d{2}(?:[T ](\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})?)?$/',
        $value,
        $parts
    )) {
        fail(400, "$label is invalid");
    }
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', substr($value, 0, 10));
    if (!$date || $date->format('Y-m-d') !== substr($value, 0, 10)) {
        fail(400, "$label is invalid");
    }
    if (isset($parts[1]) && ((int)$parts[1] > 23 || (int)$parts[2] > 59 || (int)$parts[3] > 59)) {
        fail(400, "$label is invalid");
    }
    try {
        return (new DateTimeImmutable($value))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s.v');
    } catch (Throwable) {
        fail(400, "$label is invalid");
    }
}

function patchInvoice(int $userId, int $invoiceId, array $data): never
{
    getOwnedInvoice($userId, $invoiceId);
    $updates = [];
    $params = [];
    if (array_key_exists('status', $data)) {
        if (!is_string($data['status']) || !in_array($data['status'], INVOICE_STATUSES, true)) {
            fail(400, 'Invalid invoice status');
        }
        $updates[] = 'status = ?';
        $params[] = $data['status'];
        if ($data['status'] === 'Paid' && !array_key_exists('paid_at', $data)) {
            $updates[] = 'paid_at = UTC_TIMESTAMP(3)';
        } elseif ($data['status'] === 'Advance' && !array_key_exists('advance_paid_at', $data)) {
            $updates[] = 'advance_paid_at = UTC_TIMESTAMP(3)';
        }
    }
    foreach (['paid_at', 'advance_paid_at', 'created_at'] as $field) {
        if (array_key_exists($field, $data)) {
            $updates[] = "$field = ?";
            $params[] = nullableTimestamp($data[$field], $field);
        }
    }
    if (array_key_exists('advance_required', $data)) {
        $value = booleanValue($data['advance_required'], 'advance_required');
        $updates[] = 'advance_required = ?';
        $params[] = $value ? 1 : 0;
    }
    if ($updates === []) {
        fail(400, 'No fields to update');
    }
    $params[] = $invoiceId;
    $params[] = $userId;
    $statement = database()->prepare(
        'UPDATE invoices SET ' . implode(', ', $updates) . ' WHERE id = ? AND user_id = ?'
    );
    $statement->execute($params);
    jsonResponse(['success' => true]);
}

function deleteInvoice(int $userId, int $invoiceId): never
{
    getOwnedInvoice($userId, $invoiceId);
    $statement = database()->prepare('DELETE FROM invoices WHERE id = ? AND user_id = ?');
    $statement->execute([$invoiceId, $userId]);
    jsonResponse(['success' => true, 'message' => 'Invoice deleted successfully']);
}

function invoiceStats(int $userId): never
{
    $statement = database()->prepare('SELECT status, subtotal FROM invoices WHERE user_id = ?');
    $statement->execute([$userId]);
    $revenue = 0;
    $outstanding = 0;
    $unpaidCount = 0;
    foreach ($statement->fetchAll() as $invoice) {
        $cents = decimalToScaledInt((string)$invoice['subtotal'], 2, 'Invoice subtotal');
        $amounts = calculateInvoiceAmounts($cents, (string)$invoice['status']);
        $revenue += $amounts['paid_cents'];
        $outstanding += $amounts['remaining_cents'];
        if ($invoice['status'] === 'Unpaid' || $invoice['status'] === 'Advance') {
            $unpaidCount++;
        }
    }
    jsonResponse([
        'total_revenue' => $revenue / 100,
        'outstanding_amount' => $outstanding / 100,
        'unpaid_count' => $unpaidCount,
    ]);
}

function exportInvoicesCsv(int $userId): never
{
    $statement = database()->prepare(
        'SELECT i.id, i.invoice_number, c.contact_person, i.project, i.invoice_date,
                i.status, i.subtotal, i.paid_at, i.advance_paid_at
         FROM invoices i
         LEFT JOIN clients c ON c.id = i.client_id AND c.user_id = i.user_id
         WHERE i.user_id = ? ORDER BY i.invoice_date, i.id'
    );
    $statement->execute([$userId]);
    $rows = array_map(static fn(array $invoice): array => [
        $invoice['id'], $invoice['invoice_number'], $invoice['contact_person'],
        $invoice['project'], $invoice['invoice_date'], $invoice['status'],
        $invoice['subtotal'], $invoice['paid_at'], $invoice['advance_paid_at'],
    ], $statement->fetchAll());
    responseCsv('invoices-' . date('Y-m-d') . '.csv', [
        'ID', 'Invoice #', 'Client', 'Project', 'Date', 'Status', 'Total', 'Paid Date', 'Advance Date',
    ], $rows);
}
