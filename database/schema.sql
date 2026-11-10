SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT NOT NULL AUTO_INCREMENT,
  username VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(16) NOT NULL DEFAULT 'user',
  must_change_password TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS clients (
  id BIGINT NOT NULL AUTO_INCREMENT,
  user_id BIGINT NOT NULL,
  company_name TEXT NULL,
  contact_person TEXT NULL,
  email TEXT NULL,
  phone TEXT NULL,
  address TEXT NULL,
  PRIMARY KEY (id),
  KEY idx_clients_user_id (user_id),
  CONSTRAINT fk_clients_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS company (
  id BIGINT NOT NULL AUTO_INCREMENT,
  user_id BIGINT NOT NULL,
  name TEXT NULL,
  address TEXT NULL,
  email TEXT NULL,
  phone TEXT NULL,
  bank_info_1 TEXT NULL,
  bank_info_2 TEXT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_company_user_id (user_id),
  CONSTRAINT fk_company_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS invoices (
  id BIGINT NOT NULL AUTO_INCREMENT,
  user_id BIGINT NOT NULL,
  invoice_number TEXT NULL,
  client_id BIGINT NULL,
  project TEXT NULL,
  status TEXT NULL,
  invoice_date DATE NULL,
  subtotal DECIMAL(12,2) NULL,
  notes TEXT NULL,
  advance_required TINYINT NULL DEFAULT 1,
  created_at DATETIME(3) NULL,
  paid_at DATETIME(3) NULL,
  advance_paid_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  KEY idx_invoices_user_id (user_id),
  KEY idx_invoices_client_id (client_id),
  CONSTRAINT fk_invoices_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE,
  CONSTRAINT fk_invoices_client
    FOREIGN KEY (client_id) REFERENCES clients (id)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS invoice_items (
  id BIGINT NOT NULL AUTO_INCREMENT,
  invoice_id BIGINT NOT NULL,
  position INT NOT NULL,
  title TEXT NULL,
  description TEXT NULL,
  quantity DECIMAL(12,4) NULL,
  unit_price DECIMAL(12,2) NULL,
  total DECIMAL(12,2) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_invoice_items_position (invoice_id, position),
  CONSTRAINT fk_invoice_items_invoice
    FOREIGN KEY (invoice_id) REFERENCES invoices (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
