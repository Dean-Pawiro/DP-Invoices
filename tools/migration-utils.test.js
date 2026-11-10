const assert = require("node:assert/strict");
const test = require("node:test");
const {
  formatDecimal,
  decimalUnits,
  normalizeDateTime,
  prepareRows,
  sqlLiteral,
} = require("./migration-utils");

test("formats decimals without rounding supported source values", () => {
  assert.equal(formatDecimal(5.5, 4, "quantity"), "5.5000");
  assert.equal(formatDecimal(1600, 2, "subtotal"), "1600.00");
  assert.throws(() => formatDecimal(5.50001, 4, "quantity"), /without rounding/);
});

test("sums decimal values with BigInt without imposing a column maximum", () => {
  assert.equal(decimalUnits("123456789012.34", 2, "sum"), 12345678901234n);
});

test("preserves timestamp milliseconds as MySQL fractional seconds", () => {
  assert.equal(
    normalizeDateTime("2026-11-09T15:26:00.615Z", "created_at"),
    "2026-11-09 15:26:00.615000"
  );
});

test("encodes text as a UTF-8 hex literal", () => {
  assert.equal(
    sqlLiteral("text", "O'Brien", "name"),
    "CONVERT(X'4f27427269656e' USING utf8mb4)"
  );
});

test("copies the legacy shared company profile to each user and orders items", () => {
  const rows = prepareRows({
    users: [
      { id: 2, username: "master", password_hash: "hash-b", created_at: null },
      { id: 1, username: "other", password_hash: "hash-a", created_at: null },
    ],
    clients: [
      { id: 8, user_id: 1, company_name: "", contact_person: "A", email: null, phone: null, address: null },
    ],
    company: [
      { id: 1, name: "Shared", address: null, email: null, phone: null, bank_info_1: null, bank_info_2: null },
    ],
    invoices: [
      {
        id: 4, user_id: 1, invoice_number: "INV-4", client_id: 8, project: null,
        status: "Unpaid", invoice_date: "2026-01-02", subtotal: 5.5, notes: "",
        advance_required: 1, created_at: null, paid_at: null, advance_paid_at: null,
      },
    ],
    invoice_items: [
      { id: 12, invoice_id: 4, title: "second", description: null, quantity: 1, unit_price: 2, total: 2 },
      { id: 11, invoice_id: 4, title: "first", description: null, quantity: 5.5, unit_price: 1, total: 5.5 },
    ],
  });

  assert.deepEqual(rows.company.map(({ id, user_id }) => ({ id, user_id })), [
    { id: 1, user_id: 1 },
    { id: 2, user_id: 2 },
  ]);
  assert.deepEqual(rows.invoice_items.map(({ id, position, title }) => ({ id, position, title })), [
    { id: 11, position: 0, title: "first" },
    { id: 12, position: 1, title: "second" },
  ]);
  assert.equal(rows.clients[0].company_name, "");
  assert.equal(rows.invoices[0].notes, "");
  assert.equal(rows.users[0].role, "admin");
  assert.equal(rows.users[0].must_change_password, 0);
  assert.equal(rows.users[1].role, "admin");
  assert.equal(rows.users[1].must_change_password, 1);
});
