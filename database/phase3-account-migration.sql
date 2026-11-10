SET @dp_role_exists = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'role'
);
SET @dp_role_sql = IF(
  @dp_role_exists = 0,
  'ALTER TABLE users ADD COLUMN role VARCHAR(16) NOT NULL DEFAULT ''user'' AFTER password_hash',
  'SELECT 1'
);
PREPARE dp_role_statement FROM @dp_role_sql;
EXECUTE dp_role_statement;
DEALLOCATE PREPARE dp_role_statement;

SET @dp_reset_exists = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'must_change_password'
);
SET @dp_reset_sql = IF(
  @dp_reset_exists = 0,
  'ALTER TABLE users ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0 AFTER role',
  'SELECT 1'
);
PREPARE dp_reset_statement FROM @dp_reset_sql;
EXECUTE dp_reset_statement;
DEALLOCATE PREPARE dp_reset_statement;

UPDATE users SET role = 'admin' WHERE username = 'master';
UPDATE users
SET role = 'admin'
WHERE id = (SELECT first_user_id FROM (SELECT MIN(id) AS first_user_id FROM users) AS first_user);
UPDATE users SET must_change_password = 1 WHERE username = 'master';
