<?php
declare(strict_types=1);

require_once __DIR__ . '/database.php';
require_once __DIR__ . '/http.php';

function getCompany(int $userId): never
{
    $statement = database()->prepare(
        'SELECT id, user_id, name, address, email, phone, bank_info_1, bank_info_2
         FROM company WHERE user_id = ?'
    );
    $statement->execute([$userId]);
    jsonResponse($statement->fetch() ?: new stdClass());
}

function saveCompany(int $userId, array $data): never
{
    $fields = [
        optionalString($data, 'name'),
        optionalString($data, 'address'),
        optionalString($data, 'email', 320),
        optionalString($data, 'phone', 100),
        optionalString($data, 'bank_info_1'),
        optionalString($data, 'bank_info_2'),
    ];
    $statement = database()->prepare(
        'INSERT INTO company (user_id, name, address, email, phone, bank_info_1, bank_info_2)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE name = VALUES(name), address = VALUES(address),
           email = VALUES(email), phone = VALUES(phone),
           bank_info_1 = VALUES(bank_info_1), bank_info_2 = VALUES(bank_info_2)'
    );
    $statement->execute([$userId, ...$fields]);
    jsonResponse(['success' => true]);
}
