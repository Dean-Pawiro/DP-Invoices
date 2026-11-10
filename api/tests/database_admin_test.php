<?php
declare(strict_types=1);

require_once __DIR__ . '/../lib/http.php';
require_once __DIR__ . '/../lib/database_admin.php';

function check(bool $condition, string $message): void
{
    if (!$condition) {
        fwrite(STDERR, "FAILED: $message\n");
        exit(1);
    }
}

$sql = "-- comment; with semicolon\n/*! SET x=1; */\nSET NAMES utf8mb4;\n"
    . "INSERT INTO `clients` (`company_name`) VALUES ('a;b', 'it''s', \"x\\\"y;\"); # trailing\n"
    . "INSERT INTO `clients` (`company_name`) VALUES ('end')";
$parts = splitSqlStatements($sql);
check(count($parts) === 3, 'split into three statements, got ' . count($parts));
check(str_contains($parts[1], "'a;b'") && str_contains($parts[1], "'it''s'"), 'quoted semicolons kept');
check(classifySqlStatement($parts[0]) === 'run', 'SET NAMES allowed');
check(classifySqlStatement('USE `other`') === 'skip', 'USE skipped');

foreach ([
    'DROP TABLE IF EXISTS `mysql`.`user`',
    'DROP DATABASE dp_invoices',
    'INSERT INTO `other` VALUES (1)',
    'GRANT ALL ON *.* TO x',
    'SELECT * FROM users INTO OUTFILE \'x\'',
    'SET GLOBAL max_connections=1',
] as $bad) {
    try {
        classifySqlStatement($bad);
        check(false, "should reject: $bad");
    } catch (InvalidArgumentException) {
    }
}

try {
    prepareRestoreStatements("DROP TABLE IF EXISTS `users`;");
    check(false, 'incomplete backup rejected');
} catch (InvalidArgumentException) {
}
try {
    splitSqlStatements("INSERT INTO `users` VALUES ('open");
    check(false, 'unterminated string rejected');
} catch (InvalidArgumentException) {
}

echo "Database admin helpers passed.\n";
