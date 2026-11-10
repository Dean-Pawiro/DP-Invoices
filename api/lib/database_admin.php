<?php
declare(strict_types=1);

const DB_ADMIN_TABLES = ['users', 'clients', 'company', 'invoices', 'invoice_items'];
const DB_ADMIN_MAX_UPLOAD_BYTES = 26214400;

function backupDirectory(): string
{
    $dir = $GLOBALS['app_config']['backup_dir'];
    if (!is_dir($dir) && !mkdir($dir, 0750, true) && !is_dir($dir)) {
        fail(500, 'Backup folder could not be created');
    }
    $guard = $dir . DIRECTORY_SEPARATOR . '.htaccess';
    if (!is_file($guard)) {
        file_put_contents($guard, "Require all denied\nDeny from all\n");
    }
    return $dir;
}

function databaseStatus(): never
{
    requireAdmin();
    $config = $GLOBALS['app_config']['database'];
    $label = $config['name'] . ' @ ' . $config['host'] . ':' . $config['port'];
    try {
        $pdo = database();
        $pdo->query('SELECT 1');
        $counts = [];
        foreach (DB_ADMIN_TABLES as $table) {
            $counts[$table] = (int)$pdo->query("SELECT COUNT(*) FROM `$table`")->fetchColumn();
        }
        jsonResponse(['ok' => true, 'path' => $label, 'tables' => $counts]);
    } catch (Throwable $error) {
        error_log($error->getMessage());
        jsonResponse(['ok' => false, 'path' => $label, 'error' => 'Database connection failed']);
    }
}

function databaseRestart(): never
{
    requireAdmin();
    database()->query('SELECT 1');
    jsonResponse(['message' => 'Database connection is healthy']);
}

/** Writes a full SQL dump (structure and data) of all application tables to a stream. */
function writeDatabaseDump($out): void
{
    $pdo = database();
    $write = static function (string $text) use ($out): void {
        fwrite($out, $text);
    };
    $write("-- DP-Invoices backup\n-- Created " . gmdate('Y-m-d H:i:s') . " UTC\n\n");
    $write("SET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n\n");

    foreach (DB_ADMIN_TABLES as $table) {
        $create = $pdo->query("SHOW CREATE TABLE `$table`")->fetch(PDO::FETCH_NUM);
        $write("DROP TABLE IF EXISTS `$table`;\n" . $create[1] . ";\n\n");

        $columns = [];
        foreach ($pdo->query("SHOW COLUMNS FROM `$table`") as $column) {
            $columns[] = '`' . $column['Field'] . '`';
        }
        $prefix = "INSERT INTO `$table` (" . implode(', ', $columns) . ") VALUES\n";
        $batch = [];
        foreach ($pdo->query("SELECT * FROM `$table` ORDER BY 1", PDO::FETCH_NUM) as $row) {
            $values = array_map(
                static fn($value) => $value === null ? 'NULL' : $pdo->quote((string)$value),
                $row
            );
            $batch[] = '(' . implode(', ', $values) . ')';
            if (count($batch) >= 100) {
                $write($prefix . implode(",\n", $batch) . ";\n");
                $batch = [];
            }
        }
        if ($batch) {
            $write($prefix . implode(",\n", $batch) . ";\n");
        }
        $write("\n");
    }
    $write("SET FOREIGN_KEY_CHECKS=1;\n");
}

function exportDatabase(): never
{
    requireAdmin();
    $filename = 'dp-invoices-backup-' . gmdate('Ymd-His') . '.sql';
    header('Content-Type: application/sql; charset=utf-8');
    header('Content-Disposition: attachment; filename="' . $filename . '"');
    header('Cache-Control: no-store');
    $out = fopen('php://output', 'wb');
    writeDatabaseDump($out);
    fclose($out);
    exit;
}

/** Splits SQL text into statements, ignoring comments and respecting quoted strings. */
function splitSqlStatements(string $sql): array
{
    $statements = [];
    $current = '';
    $length = strlen($sql);
    $i = 0;
    while ($i < $length) {
        $run = strcspn($sql, "'\"`;-#/", $i);
        $current .= substr($sql, $i, $run);
        $i += $run;
        if ($i >= $length) {
            break;
        }
        $char = $sql[$i];
        if ($char === ';') {
            $statements[] = trim($current);
            $current = '';
            $i++;
        } elseif ($char === "'" || $char === '"' || $char === '`') {
            $start = $i++;
            while ($i < $length) {
                if ($sql[$i] === '\\' && $char !== '`') {
                    $i += 2;
                    continue;
                }
                if ($sql[$i] === $char) {
                    if (($sql[$i + 1] ?? '') === $char) {
                        $i += 2;
                        continue;
                    }
                    break;
                }
                $i++;
            }
            if ($i >= $length) {
                throw new InvalidArgumentException('Unterminated quoted string in SQL file');
            }
            $i++;
            $current .= substr($sql, $start, $i - $start);
        } elseif ($char === '#' || ($char === '-' && ($sql[$i + 1] ?? '') === '-' && preg_match('/\s/', $sql[$i + 2] ?? "\n"))) {
            $end = strpos($sql, "\n", $i);
            $i = $end === false ? $length : $end + 1;
            $current .= ' ';
        } elseif ($char === '/' && ($sql[$i + 1] ?? '') === '*') {
            $end = strpos($sql, '*/', $i + 2);
            if ($end === false) {
                throw new InvalidArgumentException('Unterminated comment in SQL file');
            }
            $i = $end + 2;
            $current .= ' ';
        } else {
            $current .= $char;
            $i++;
        }
    }
    if (trim($current) !== '') {
        $statements[] = trim($current);
    }
    return array_values(array_filter($statements, static fn(string $s): bool => $s !== ''));
}

/**
 * Returns 'skip' for harmless statements to ignore, 'run' for allowed ones,
 * and throws for anything else so unexpected SQL never reaches the database.
 */
function classifySqlStatement(string $statement): string
{
    $tables = implode('|', DB_ADMIN_TABLES);
    $table = '`?(?:' . $tables . ')`?';
    if (preg_match('/^(CREATE\s+DATABASE|USE)\b/i', $statement)) {
        return 'skip';
    }
    $allowed = [
        '/^SET\s+NAMES\s+[a-z0-9_]+(\s+COLLATE\s+[a-z0-9_]+)?$/i',
        '/^SET\s+(@@)?(SESSION\.)?(FOREIGN_KEY_CHECKS|UNIQUE_CHECKS|SQL_MODE|TIME_ZONE|AUTOCOMMIT)\s*=\s*[\'"a-z0-9_+:,\- ]+$/i',
        '/^SET\s+@[a-z0-9_]+\s*=\s*@@?[a-z0-9_.]+$/i',
        '/^(START\s+TRANSACTION|BEGIN|COMMIT|UNLOCK\s+TABLES)$/i',
        '/^LOCK\s+TABLES\s+' . $table . '\s+WRITE$/i',
        '/^DROP\s+TABLE\s+IF\s+EXISTS\s+' . $table . '$/i',
        '/^CREATE\s+TABLE\s+(IF\s+NOT\s+EXISTS\s+)?' . $table . '\s*\(/i',
        '/^ALTER\s+TABLE\s+' . $table . '\s+/i',
        '/^INSERT\s+INTO\s+' . $table . '\s*(\(|VALUES\b)/i',
    ];
    foreach ($allowed as $pattern) {
        if (preg_match($pattern, $statement)) {
            return 'run';
        }
    }
    $preview = mb_substr(preg_replace('/\s+/', ' ', $statement), 0, 60);
    throw new InvalidArgumentException('Unsupported statement in SQL file: ' . $preview);
}

/** Validates the whole SQL file up front and returns the statements to execute. */
function prepareRestoreStatements(string $sql): array
{
    if (str_contains($sql, "\0")) {
        throw new InvalidArgumentException('File is not a text SQL backup');
    }
    $run = [];
    $created = [];
    foreach (splitSqlStatements($sql) as $statement) {
        if (classifySqlStatement($statement) === 'skip') {
            continue;
        }
        if (preg_match('/^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([a-z_]+)`?/i', $statement, $match)) {
            $created[strtolower($match[1])] = true;
        }
        $run[] = $statement;
    }
    foreach (DB_ADMIN_TABLES as $table) {
        if (!isset($created[$table])) {
            throw new InvalidArgumentException("Backup is missing the `$table` table");
        }
    }
    return $run;
}

function executeRestore(array $statements): void
{
    $pdo = database();
    $pdo->exec('SET FOREIGN_KEY_CHECKS=0');
    try {
        foreach ($statements as $statement) {
            $pdo->exec($statement);
        }
        $admins = (int)$pdo->query("SELECT COUNT(*) FROM users WHERE role = 'admin'")->fetchColumn();
        if ($admins < 1) {
            throw new RuntimeException('Backup contains no administrator account');
        }
    } finally {
        $pdo->exec('SET FOREIGN_KEY_CHECKS=1');
    }
}

function saveSafetyBackup(): string
{
    $name = 'pre-restore-' .     gmdate('Ymd-His') . '-' . bin2hex(random_bytes(2)) . '.sql';
    $path = backupDirectory() . DIRECTORY_SEPARATOR . $name;
    $handle = fopen($path, 'wb');
    writeDatabaseDump($handle);
    fclose($handle);
    return $path;
}

/** Restores SQL text, rolling back to a safety backup if anything fails. */
function restoreFromSql(string $sql): void
{
    try {
        $statements = prepareRestoreStatements($sql);
    } catch (InvalidArgumentException $error) {
        fail(400, $error->getMessage());
    }
    $safety = saveSafetyBackup();
    try {
        executeRestore($statements);
    } catch (Throwable $error) {
        error_log('Restore failed: ' . $error->getMessage());
        try {
            executeRestore(prepareRestoreStatements((string)file_get_contents($safety)));
        } catch (Throwable $rollbackError) {
            error_log('Rollback failed: ' . $rollbackError->getMessage());
            fail(500, 'Restore failed and automatic rollback also failed. Safety backup: ' . basename($safety));
        }
        fail(500, trim('Restore failed; your previous data was put back. ' . (
            $GLOBALS['app_config']['debug'] ? $error->getMessage() : ''
        )));
    }
}

function importDatabase(): never
{
    requireAdmin();
    $file = $_FILES['database'] ?? null;
    if (!is_array($file) || !isset($file['error'])) {
        fail(400, 'No file uploaded');
    }
    if ($file['error'] === UPLOAD_ERR_INI_SIZE || $file['error'] === UPLOAD_ERR_FORM_SIZE) {
        fail(413, 'File is larger than the server upload limit');
    }
    if ($file['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
        fail(400, 'Upload failed');
    }
    if ($file['size'] > DB_ADMIN_MAX_UPLOAD_BYTES) {
        fail(413, 'File is too large (25 MB maximum)');
    }
    if (strtolower(pathinfo((string)$file['name'], PATHINFO_EXTENSION)) !== 'sql') {
        fail(400, 'Only .sql backup files are accepted');
    }
    restoreFromSql((string)file_get_contents($file['tmp_name']));
    jsonResponse(['message' => 'Database imported successfully. A safety backup of the previous data was saved.']);
}

function listBackups(): never
{
    requireAdmin();
    $files = glob(backupDirectory() . DIRECTORY_SEPARATOR . '*.sql') ?: [];
    $names = array_map('basename', $files);
    rsort($names);
    jsonResponse(['backups' => $names]);
}

function useBackup(array $data): never
{
    requireAdmin();
    $name = requiredString($data, 'filename', 200);
    if (!preg_match('/^[A-Za-z0-9._-]+\.sql$/', $name)) {
        fail(400, 'Invalid backup name');
    }
    $path = backupDirectory() . DIRECTORY_SEPARATOR . $name;
    if (!is_file($path)) {
        fail(404, 'Backup not found');
    }
    restoreFromSql((string)file_get_contents($path));
    jsonResponse(['message' => 'Backup restored successfully']);
}

function deleteAllBackups(): never
{
    requireAdmin();
    $deleted = 0;
    foreach (glob(backupDirectory() . DIRECTORY_SEPARATOR . '*.sql') ?: [] as $file) {
        if (unlink($file)) {
            $deleted++;
        }
    }
    jsonResponse(['deleted' => $deleted]);
}
