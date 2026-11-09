const path = require("path");
const mysql = require("mysql2/promise");
const {
  decimalUnits,
  loadSourceData,
  normalizeDate,
  normalizeDateTime,
  parseOptions,
  prepareRows,
  TABLES,
} = require("./migration-utils");

const root = path.resolve(__dirname, "..");
const defaultSource = path.join(root, "resources", "invoices.db");

function normalizeTargetValue(type, value, label) {
  if (value === null || value === undefined) return null;
  if (type === "date") return normalizeDate(value, label);
  if (type === "datetime") return normalizeDateTime(value, label);
  if (type === "decimal2") return decimalUnits(value, 2, label).toString();
  if (type === "decimal4") return decimalUnits(value, 4, label).toString();
  if (type === "integer" || type === "nullableInteger") {
    const number = Number(value);
    if (!Number.isSafeInteger(number)) throw new Error(`${label} is not a safe integer`);
    return number;
  }
  return value;
}

function expectedComparableValue(type, value, label) {
  if (value === null || value === undefined) return null;
  if (type === "decimal2") return decimalUnits(value, 2, label).toString();
  if (type === "decimal4") return decimalUnits(value, 4, label).toString();
  return value;
}

function compareRows(table, expectedRows, actualRows, context) {
  const { columns, types } = TABLES[table];
  if (expectedRows.length !== actualRows.length) {
    throw new Error(`${table} row count differs in ${context}`);
  }
  expectedRows.forEach((expected, rowIndex) => {
    const actual = actualRows[rowIndex];
    for (let index = 0; index < columns.length; index += 1) {
      const column = columns[index];
      const type = types[index];
      const expectedValue = expectedComparableValue(type, expected[column], `${table}.${column}`);
      const actualValue = normalizeTargetValue(type, actual[column], `${table}.${column}`);
      if (expectedValue !== actualValue) {
        throw new Error(`${table} row ${rowIndex + 1} differs at ${column} in ${context}`);
      }
    }
  });
}

function sumUnits(rows, column, scale) {
  return rows.reduce((sum, row) => sum + decimalUnits(row[column], scale, column), 0n);
}

function shuffled(values) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

async function getRows(connection, table, where = "", params = []) {
  const { columns } = TABLES[table];
  const orderBy = table === "invoice_items" ? "invoice_id, position" : "id";
  const [rows] = await connection.execute(
    `SELECT ${columns.join(", ")} FROM ${table} ${where} ORDER BY ${orderBy}`,
    params
  );
  return rows;
}

async function main() {
  const options = parseOptions(process.argv.slice(2));
  if (options.help) {
    console.log("Usage: MYSQL_DATABASE=dp_invoices node tools/verify-migration.js [--source path]");
    return;
  }

  const sourcePath = path.resolve(options.source || defaultSource);
  const source = await loadSourceData(sourcePath);
  const expected = prepareRows(source);
  const connection = await mysql.createConnection({
    host: process.env.MYSQL_HOST || "127.0.0.1",
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || "root",
    password: process.env.MYSQL_PASSWORD || "",
    database: process.env.MYSQL_DATABASE || "dp_invoices",
    dateStrings: true,
    timezone: "Z",
    supportBigNumbers: true,
    bigNumberStrings: false,
  });

  try {
    for (const table of Object.keys(TABLES)) {
      const [result] = await connection.execute(`SELECT COUNT(*) AS count FROM ${table}`);
      if (Number(result[0].count) !== expected[table].length) {
        throw new Error(
          `${table} row count mismatch: SQLite expects ${expected[table].length}, MySQL has ${result[0].count}`
        );
      }
      console.log(`PASS row count: ${table} (${expected[table].length})`);
    }

    for (const table of ["users", "clients", "company"]) {
      const actual = await getRows(connection, table);
      compareRows(table, expected[table], actual, "full-table comparison");
      console.log(`PASS full data comparison: ${table}`);
    }

    const [invoiceSums] = await connection.execute(
      "SELECT COALESCE(SUM(subtotal), 0) AS total FROM invoices"
    );
    const sqliteInvoiceSum = sumUnits(expected.invoices, "subtotal", 2);
    const mysqlInvoiceSum = decimalUnits(invoiceSums[0].total, 2, "MySQL invoice subtotal sum");
    if (sqliteInvoiceSum !== mysqlInvoiceSum) {
      throw new Error("Invoice subtotal sum differs between SQLite and MySQL");
    }
    console.log(`PASS invoice subtotal sum (${sqliteInvoiceSum} cents)`);

    const [itemSums] = await connection.execute(
      "SELECT COALESCE(SUM(total), 0) AS total FROM invoice_items"
    );
    const sqliteItemSum = sumUnits(expected.invoice_items, "total", 2);
    const mysqlItemSum = decimalUnits(itemSums[0].total, 2, "MySQL line-item total sum");
    if (sqliteItemSum !== mysqlItemSum) {
      throw new Error("Invoice line-item total sum differs between SQLite and MySQL");
    }
    console.log(`PASS line-item total sum (${sqliteItemSum} cents)`);

    const sampledInvoices = shuffled(expected.invoices).slice(0, 10);
    if (sampledInvoices.length > 0) {
      const ids = sampledInvoices.map((invoice) => invoice.id);
      const placeholders = ids.map(() => "?").join(", ");
      const actualInvoices = await getRows(
        connection,
        "invoices",
        `WHERE id IN (${placeholders})`,
        ids
      );
      const expectedItems = expected.invoice_items.filter((item) => ids.includes(item.invoice_id));
      const actualItems = await getRows(
        connection,
        "invoice_items",
        `WHERE invoice_id IN (${placeholders})`,
        ids
      );
      compareRows("invoices", sampledInvoices.sort((a, b) => a.id - b.id), actualInvoices, "random spot check");
      compareRows("invoice_items", expectedItems, actualItems, "random spot check and item order");
    }
    console.log(`PASS end-to-end invoice spot checks (${sampledInvoices.length})`);
    console.log("Migration verification passed.");
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(`Migration verification failed: ${error.message}`);
  process.exitCode = 1;
});
