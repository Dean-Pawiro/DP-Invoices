<?php
declare(strict_types=1);

require_once __DIR__ . '/database.php';
require_once __DIR__ . '/http.php';

function listClients(int $userId): never
{
    $statement = database()->prepare(
        'SELECT id, user_id, company_name, contact_person, email, phone, address
         FROM clients WHERE user_id = ? ORDER BY contact_person ASC'
    );
    $statement->execute([$userId]);
    jsonResponse($statement->fetchAll());
}

function getClient(int $userId, int $clientId): array
{
    $statement = database()->prepare(
        'SELECT id, user_id, company_name, contact_person, email, phone, address
         FROM clients WHERE id = ? AND user_id = ?'
    );
    $statement->execute([$clientId, $userId]);
    $client = $statement->fetch();
    if (!$client) {
        fail(404, 'Client not found');
    }
    return $client;
}

function clientFields(array $data): array
{
    return [
        optionalString($data, 'company_name'),
        optionalString($data, 'contact_person'),
        optionalString($data, 'email', 320),
        optionalString($data, 'phone', 100),
        optionalString($data, 'address'),
    ];
}

function createClient(int $userId, array $data): never
{
    $fields = clientFields($data);
    if ($fields[1] === null || trim($fields[1]) === '') {
        fail(400, 'Contact person is required');
    }
    $statement = database()->prepare(
        'INSERT INTO clients (user_id, company_name, contact_person, email, phone, address)
         VALUES (?, ?, ?, ?, ?, ?)'
    );
    $statement->execute([$userId, ...$fields]);
    jsonResponse(['success' => true, 'client_id' => (int)database()->lastInsertId()]);
}

function updateClient(int $userId, int $clientId, array $data): never
{
    getClient($userId, $clientId);
    $fields = clientFields($data);
    if ($fields[1] === null || trim($fields[1]) === '') {
        fail(400, 'Contact person is required');
    }
    $statement = database()->prepare(
        'UPDATE clients SET company_name = ?, contact_person = ?, email = ?, phone = ?, address = ?
         WHERE id = ? AND user_id = ?'
    );
    $statement->execute([...$fields, $clientId, $userId]);
    jsonResponse(['success' => true]);
}

function deleteClient(int $userId, int $clientId): never
{
    getClient($userId, $clientId);
    $invoices = database()->prepare('SELECT COUNT(*) FROM invoices WHERE client_id = ? AND user_id = ?');
    $invoices->execute([$clientId, $userId]);
    if ((int)$invoices->fetchColumn() > 0) {
        fail(409, 'This client has invoices and cannot be deleted');
    }
    $statement = database()->prepare('DELETE FROM clients WHERE id = ? AND user_id = ?');
    $statement->execute([$clientId, $userId]);
    jsonResponse(['success' => true]);
}

function exportClientsCsv(int $userId): never
{
    $statement = database()->prepare(
        'SELECT contact_person, company_name, email, phone, address
         FROM clients WHERE user_id = ? ORDER BY contact_person ASC'
    );
    $statement->execute([$userId]);
    $rows = array_map(
        static fn(array $client): array => [
            $client['contact_person'],
            $client['company_name'],
            $client['email'],
            $client['phone'],
            $client['address'],
        ],
        $statement->fetchAll()
    );
    responseCsv('clients-' . date('Y-m-d') . '.csv', [
        'Contact Person', 'Company Name', 'Email', 'Phone', 'Address',
    ], $rows);
}
