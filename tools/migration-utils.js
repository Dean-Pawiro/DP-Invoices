const fs = require("fs");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();

const TABLES = {
  users: {
    columns: ["id", "username", "password_hash", "role", "must_change_password", "created_at"],
    types: ["integer", "text", "text", "text", "integer", "datetime"],
  },
  clients: {
    columns: ["id", "user_id", "company_name", "contact_person", "email", "phone", "address"],
    types: ["integer", "integer", "text", "text", "text", "text", "text"],
  },
  company: {
    columns: ["id", "user_id", "name", "address", "email", "phone", "bank_info_1", "bank_info_2"],
    types: ["integer", "integer", "text", "text", "text", "text", "text", "text"],
  },
  invoices: {
    columns: [
      "id", "user_id", "invoice_number", "client_id", "project", "status",
      "invoice_date", "subtotal", "notes", "advance_required", "created_at",
      "paid_at", "advance_paid_at",
    ],
    types: [
      "integer", "integer", "text", "nullableInteger", "text", "text",
      "date", "decimal2", "text", "nullableInteger", "datetime",
      "datetime", "datetime",
    ],
  },
  invoice_items: {
    columns: [
      "id", "invoice_id", "position", "title", "description", "quantity",
      "unit_price", "total",
    ],
    types: [
      "integer", "integer", "integer", "text", "text", "decimal4",
      "decimal2", "decimal2",
    ],
  },
};

function parseOptions(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const option = argv[index];
    if (option === "--force" || option === "--help") {
      options[option.slice(2)] = true;
      continue;
    }
    if (!["--source", "--output"].includes(option)) {
      throw new Error(`Unknown option: ${option}`);
    }
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) {
      throw new Error(`Missing value for ${option}`);
    }
    options[option.slice(2)] = value;
    index += 1;
  }
  return options;
}

function openSqliteReadOnly(sourcePath) {
  return new Promise((resolve, reject) => {
    const database = new sqlite3.Database(sourcePath, sqlite3.OPEN_READONLY, (error) => {
      if (error) reject(error);
      else resolve(database);
    });
  });
}

function all(database, sql) {
  return new Promise((resolve, reject) => {
    database.all(sql, (error, rows) => {
      if (error) reject(error);
      else resolve(rows);
    });
  });
}

async function loadSourceData(sourcePath) {
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`SQLite source file not found: ${sourcePath}`);
  }

  const database = await openSqliteReadOnly(sourcePath);
  try {
    const data = {};
    for (const table of Object.keys(TABLES)) {
      const orderBy = table === "invoice_items" ? "invoice_id, id" : "id";
      data[table] = await all(database, `SELECT * FROM "${table}" ORDER BY ${orderBy}`);
    }
    return data;
  } finally {
    await new Promise((resolve, reject) => {
      database.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }
}

function assertInteger(value, label) {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  if (!Number.isSafeInteger(number)) {
    throw new Error(`${label} must be a safe integer`);
  }
  return number;
}

function normalizeText(value, label) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new Error(`${label} must be text or NULL`);
  }
  return value;
}

function formatDecimal(value, scale, label) {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  if (!Number.isFinite(number)) {
    throw new Error(`${label} must be a finite number`);
  }

  const factor = 10 ** scale;
  const scaled = number * factor;
  const rounded = Math.round(scaled);
  const tolerance = Math.max(1e-7, Number.EPSILON * Math.abs(scaled) * 4);
  if (Math.abs(scaled - rounded) > tolerance || Math.abs(rounded) > 999999999999) {
    throw new Error(`${label} cannot be represented without rounding in DECIMAL(12,${scale})`);
  }

  const absolute = BigInt(Math.abs(rounded));
  const whole = absolute / BigInt(factor);
  const fraction = String(absolute % BigInt(factor)).padStart(scale, "0");
  const sign = rounded < 0 ? "-" : "";
  return `${sign}${whole}.${fraction}`;
}

function isValidDate(date) {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function normalizeDate(value, label) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") throw new Error(`${label} must be a date or NULL`);
  const date = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isValidDate(date)) {
    throw new Error(`${label} has an invalid date`);
  }
  return date;
}

function normalizeDateTime(value, label) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") throw new Error(`${label} must be a timestamp or NULL`);

  const match = value.match(
    /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})?)?$/
  );
  if (!match || !isValidDate(match[1])) {
    throw new Error(`${label} has an invalid timestamp`);
  }

  const time = match[2] || "00:00:00";
  const fraction = (match[3] || "").padEnd(6, "0");
  const zone = match[4];
  if (zone && zone !== "Z") {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) throw new Error(`${label} has an invalid timezone`);
    return `${parsed.toISOString().slice(0, 19).replace("T", " ")}.${fraction}`;
  }
  return `${match[1]} ${time}.${fraction}`;
}

function sqlLiteral(type, value, label) {
  if (value === null || value === undefined) return "NULL";
  if (type === "text") {
    const text = normalizeText(value, label);
    return `CONVERT(X'${Buffer.from(text, "utf8").toString("hex")}' USING utf8mb4)`;
  }
  if (type === "date") {
    const date = normalizeDate(value, label);
    return date === null ? "NULL" : `'${date}'`;
  }
  if (type === "datetime") {
    const dateTime = normalizeDateTime(value, label);
    return dateTime === null ? "NULL" : `'${dateTime}'`;
  }
  if (type === "decimal2" || type === "decimal4") {
    const scale = type === "decimal2" ? 2 : 4;
    return formatDecimal(value, scale, label);
  }
  if (type === "integer" || type === "nullableInteger") {
    const integer = assertInteger(value, label);
    return integer === null ? "NULL" : String(integer);
  }
  throw new Error(`Unknown SQL value type: ${type}`);
}

function prepareRows(source) {
  const users = [...source.users].sort((a, b) => a.id - b.id);
  const userIds = new Set(users.map((row) => assertInteger(row.id, "users.id")));
  const clientsById = new Map();

  const normalizedUsers = users.map((row, index) => ({
    id: assertInteger(row.id, "users.id"),
    username: normalizeText(row.username, "users.username"),
    password_hash: normalizeText(row.password_hash, "users.password_hash"),
    role: index === 0 || row.username === "master" ? "admin" : "user",
    must_change_password: row.username === "master" ? 1 : 0,
    created_at: normalizeDateTime(row.created_at, "users.created_at"),
  }));
  const normalizedClients = source.clients.map((row) => {
    const userId = assertInteger(row.user_id, `clients.${row.id}.user_id`);
    if (!userIds.has(userId)) throw new Error(`Client ${row.id} has no matching user`);
    const client = {
      id: assertInteger(row.id, "clients.id"),
      user_id: userId,
      company_name: normalizeText(row.company_name, "clients.company_name"),
      contact_person: normalizeText(row.contact_person, "clients.contact_person"),
      email: normalizeText(row.email, "clients.email"),
      phone: normalizeText(row.phone, "clients.phone"),
      address: normalizeText(row.address, "clients.address"),
    };
    clientsById.set(client.id, client);
    return client;
  });

  if (source.company.length > 1) {
    throw new Error("Legacy company table has multiple rows; per-user mapping needs review");
  }
  if (source.company.length === 1 && users.length === 0) {
    throw new Error("Cannot map the shared company profile because there are no users");
  }
  let nextCompanyId = source.company.length
    ? assertInteger(source.company[0].id, "company.id")
    : 0;
  const normalizedCompany = source.company.length === 0
    ? []
    : users.map((user, index) => {
        const row = source.company[0];
        const id = index === 0 ? nextCompanyId : ++nextCompanyId;
        return {
          id,
          user_id: assertInteger(user.id, "users.id"),
          name: normalizeText(row.name, "company.name"),
          address: normalizeText(row.address, "company.address"),
          email: normalizeText(row.email, "company.email"),
          phone: normalizeText(row.phone, "company.phone"),
          bank_info_1: normalizeText(row.bank_info_1, "company.bank_info_1"),
          bank_info_2: normalizeText(row.bank_info_2, "company.bank_info_2"),
        };
      });

  const normalizedInvoices = source.invoices.map((row) => {
    const userId = assertInteger(row.user_id, `invoices.${row.id}.user_id`);
    if (!userIds.has(userId)) throw new Error(`Invoice ${row.id} has no matching user`);
    const clientId = assertInteger(row.client_id, `invoices.${row.id}.client_id`);
    const client = clientId === null ? null : clientsById.get(clientId);
    if (clientId !== null && !client) throw new Error(`Invoice ${row.id} has no matching client`);
    if (client && client.user_id !== userId) {
      throw new Error(`Invoice ${row.id} and its client belong to different users`);
    }
    return {
      id: assertInteger(row.id, "invoices.id"),
      user_id: userId,
      invoice_number: normalizeText(row.invoice_number, "invoices.invoice_number"),
      client_id: clientId,
      project: normalizeText(row.project, "invoices.project"),
      status: normalizeText(row.status, "invoices.status"),
      invoice_date: normalizeDate(row.invoice_date, "invoices.invoice_date"),
      subtotal: formatDecimal(row.subtotal, 2, "invoices.subtotal"),
      notes: normalizeText(row.notes, "invoices.notes"),
      advance_required: assertInteger(row.advance_required, "invoices.advance_required"),
      created_at: normalizeDateTime(row.created_at, "invoices.created_at"),
      paid_at: normalizeDateTime(row.paid_at, "invoices.paid_at"),
      advance_paid_at: normalizeDateTime(row.advance_paid_at, "invoices.advance_paid_at"),
    };
  });

  const invoiceIds = new Set(normalizedInvoices.map((row) => row.id));
  const positions = new Map();
  const normalizedItems = [...source.invoice_items]
    .sort((a, b) => a.invoice_id - b.invoice_id || a.id - b.id)
    .map((row) => {
      const invoiceId = assertInteger(row.invoice_id, `invoice_items.${row.id}.invoice_id`);
      if (!invoiceIds.has(invoiceId)) throw new Error(`Invoice item ${row.id} has no matching invoice`);
      const position = positions.get(invoiceId) || 0;
      positions.set(invoiceId, position + 1);
      return {
        id: assertInteger(row.id, "invoice_items.id"),
        invoice_id: invoiceId,
        position,
        title: normalizeText(row.title, "invoice_items.title"),
        description: normalizeText(row.description, "invoice_items.description"),
        quantity: formatDecimal(row.quantity, 4, "invoice_items.quantity"),
        unit_price: formatDecimal(row.unit_price, 2, "invoice_items.unit_price"),
        total: formatDecimal(row.total, 2, "invoice_items.total"),
      };
    });

  return {
    users: normalizedUsers,
    clients: normalizedClients.sort((a, b) => a.id - b.id),
    company: normalizedCompany.sort((a, b) => a.id - b.id),
    invoices: normalizedInvoices.sort((a, b) => a.id - b.id),
    invoice_items: normalizedItems,
  };
}

function buildInsertStatements(rows) {
  const statements = [];
  for (const [table, definition] of Object.entries(TABLES)) {
    const tableRows = rows[table];
    if (tableRows.length === 0) continue;
    const columns = definition.columns.join(", ");
    const values = tableRows.map((row, rowIndex) => {
      const literals = definition.columns.map((column, columnIndex) =>
        sqlLiteral(
          definition.types[columnIndex],
          row[column],
          `${table}[${rowIndex}].${column}`
        )
      );
      return `(${literals.join(", ")})`;
    });
    statements.push(`INSERT INTO ${table} (${columns}) VALUES\n${values.join(",\n")};`);
  }
  return statements;
}

function decimalUnits(value, scale, label) {
  if (value === null || value === undefined) return 0n;
  const fixed = typeof value === "number" ? formatDecimal(value, scale, label) : String(value);
  const match = fixed.match(/^(-?)(\d+)(?:\.(\d+))?$/);
  if (!match) throw new Error(`${label} is not a decimal`);
  const fraction = match[3] || "";
  if (fraction.length > scale && /[1-9]/.test(fraction.slice(scale))) {
    throw new Error(`${label} has more than ${scale} decimal places`);
  }
  const units = BigInt(match[2]) * BigInt(10 ** scale)
    + BigInt(fraction.slice(0, scale).padEnd(scale, "0") || "0");
  return match[1] ? -units : units;
}

module.exports = {
  TABLES,
  buildInsertStatements,
  decimalUnits,
  formatDecimal,
  loadSourceData,
  normalizeDate,
  normalizeDateTime,
  parseOptions,
  prepareRows,
  sqlLiteral,
};
