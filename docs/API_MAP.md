# Existing API and SQLite Map

Phase 0 baseline for replacing the Express/SQLite backend. This describes the
current code in this checkout; preserve compatible behavior where intended,
but do not carry forward the access-control gaps listed below.

## Runtime and API URL behavior

- The API is mounted at `/api` by `backend/index.js`.
- The React Axios client in `frontend/src/api.js` uses
  `window.location.origin` as its base URL. Most callers pass paths beginning
  with `/api`.
- Authentication calls in `App.js`, `Login.js`, and `Settings.js` use
  root-relative `fetch('/api/...')`.
- The invoices screen constructs preview links with
  `http://localhost:5000/api` in development and `window.location.origin + '/api'`
  otherwise. Its PDF download uses Axios.
- The frontend development proxy points to `http://localhost:5000`.
- Electron loads the React build with `file://` while starting the backend on
  port 5000. The current root-relative `fetch` calls and Axios origin-based
  configuration do not reliably target that backend from a `file://` page.
- There is no backend CSV endpoint. Invoice and client CSV exports are
  generated in the browser from the currently displayed/filtered rows.

## Authentication terminology

- **Session only:** the endpoint depends on an Express session, but does not
  consistently enforce that one exists.
- **Required:** the route explicitly checks for a logged-in session.
- **No:** no session/authentication check is performed.

The global Express session middleware uses the default in-memory store,
`secure: false`, and the default secret `change-this-secret` if
`SESSION_SECRET` is unset. `clients.js` applies a login-check middleware to all
client endpoints. The invoices router's login middleware is commented out.

## Endpoint contract

All paths below are relative to `/api`. JSON object keys reflect the current
JavaScript API; field names and casing are significant.

### Health

| Method and path | Request | Response | Auth |
|---|---|---|---|
| `GET /health` | None | `{ "status": "ok" }` | No |

### Authentication

| Method and path | Request | Response | Auth |
|---|---|---|---|
| `POST /auth/register` | JSON `{ username, password }` | `200` `{ success: true, userId }`; errors include `400` missing fields, `409` duplicate username | No; creates a session on success |
| `POST /auth/login` | JSON `{ username, password }` | `200` `{ success: true, userId }`; `400` missing fields or `401` invalid credentials | No; creates a session on success |
| `POST /auth/logout` | None | `{ success: true }` | No; destroys the current session if present |
| `GET /auth/me` | None | `{ user: { id, username } }`; `401` `{ error }` when not logged in | Required |
| `POST /auth/update` | JSON `{ username, password, newPassword? }`; `password` is the current password | `{ success: true }`; errors include `400`, `401`, `409`, and `500` with `{ error }` | Required |

Registration exists as an API endpoint, but there is no registration screen in
the current React app.

### Clients

The client router requires login for every route. List/detail responses use
database columns: `id`, `user_id`, `company_name`, `contact_person`, `email`,
`phone`, and `address`.

| Method and path | Request | Response | Auth |
|---|---|---|---|
| `GET /clients` | None | Array of clients belonging to the current user, ordered by contact person | Required |
| `GET /clients/:id` | None | Client object, or `{}` if not found/not owned | Required |
| `POST /clients` | JSON `{ contact_person, email, phone, address, company_name? }` | `{ success: true, client_id }` | Required |
| `PUT /clients/:id` | JSON `{ contact_person, email, phone, address, company_name? }` | `{ success: true }` | Required |
| `DELETE /clients/:id` | None | `{ success: true }` | Required |

### Invoices

The invoices router has no active authentication middleware. Some handlers
filter by `req.session.userId`; others do not. Responses and parameters below
describe the current implementation.

| Method and path | Request | Response | Auth / ownership behavior |
|---|---|---|---|
| `GET /invoices` | None | Array of invoice columns plus joined `company_name` and `contact_person` | No explicit login check; query filters by session `userId` |
| `POST /invoices` | JSON `{ client_id, project?, status?, notes?, items?: [{ title, description, quantity, unit_price }], advance_required? }` | `{ success: true, invoice_number, invoice_id }` | No explicit login check; inserts session `userId` |
| `GET /invoices/:id` | None | Invoice columns plus `items` array; `404` `{ error: "Invoice not found" }` | No explicit login check; query filters by session `userId` |
| `PATCH /invoices/:id` | JSON with any of `status`, `paid_at`, `advance_paid_at`, `created_at`, `advance_required` | `{ success: true }`; `400` `{ error: "No fields to update" }` if empty | No login or owner filter |
| `PUT /invoices/:id` | JSON `{ client_id, invoice_number, invoice_date, project?, status?, notes?, items?, created_at?, paid_at?, advance_paid_at?, advance_required? }` | `{ success: true, message: "Invoice updated successfully" }` | No login or owner filter |
| `DELETE /invoices/:id` | None | `{ success: true, message: "Invoice deleted successfully" }` | No login or owner filter |
| `GET /invoices/:id/preview` | None | HTML invoice document; errors use JSON `{ error }` (including `404`, `500`, and `504`) | No login or owner filter |
| `GET /invoices/:id/pdf/:invoice` | None | PDF bytes; filename is based on `:invoice` and invoice status | No login or owner filter |
| `GET /invoices/stats/overview` | None | `{ total_revenue, outstanding_amount, unpaid_count }` | No login or user filter; sums/counts across all invoices |

Invoice creation generates a date-based `Invoice-YYMMDD` plus letter number.
The backend calculates subtotals from line items. The preview treats an
`Advance` invoice as half paid only when `advance_required` is true; `Paid` is
fully paid. Dashboard statistics count all users' invoices and always treat
`Advance` as half paid, regardless of `advance_required`.

The preview includes company/client details, line items, payment totals, notes,
bank information, status watermark, and browser print/PDF links. The legacy PDF route
used Puppeteer/Chromium to render the preview; the PHP API uses Dompdf.

### Company and rates

| Method and path | Request | Response | Auth |
|---|---|---|---|
| `GET /company` | None | Shared company row with `id`, `name`, `address`, `email`, `phone`, `bank_info_1`, `bank_info_2`, or `{}` | No |
| `POST /company` | JSON `{ name, address, email, phone, bank_info_1, bank_info_2 }` | `{ success: true }` | No |
| `GET /rates/cme` | None | `{ usd, eur, source, type, businessDate?, updatedTime? }`; upstream/parse failures return `502` `{ message }` | No |

Company details are stored in the single row with `id = 1`, shared by all
users. CME rates are fetched from the external CME site, with an HTML parsing
fallback; the frontend caches the last result in local storage.

### Database and backups

| Method and path | Request | Response | Auth |
|---|---|---|---|
| `GET /database/export` | None | SQLite file download named `invoices-backup-YYYY-MM-DD.db`; `404`/`500` errors are JSON | No |
| `GET /database/status` | None | `{ ok: true, path }` or `500` `{ ok: false, error, path }` | No |
| `POST /database/import` | Multipart form field `database` containing a file | `{ success: true, message, backupPath }`; errors include `400`/`500` `{ error }` | No |
| `POST /database/restart` | None | `{ success: true, message }` or `500` `{ error }` | No |
| `GET /database/backups` | None | `{ backups: [filename, ...] }` | No |
| `POST /database/backups/use` | JSON `{ filename }` | `{ success: true, message }`; errors include `400`/`404`/`500` `{ error }` | No |
| `POST /database/backups/delete-all` | None | `{ success: true, deleted }` | No |

Database import replaces the live SQLite file, after making a timestamped
backup when the current database exists. Backup endpoints operate on local
database files. They are currently not protected by authentication.

## SQLite schema and current data baseline

The inspected development database is `resources/invoices.db`, opened in
read-only mode for this audit. The user confirmed this is the authoritative
SQLite source for migration. Its observed table counts were:

| Table | Rows |
|---|---:|
| `users` | 1 |
| `clients` | 6 |
| `company` | 1 |
| `invoices` | 11 |
| `invoice_items` | 13 |

`PRAGMA foreign_key_check` reported no violations. `PRAGMA foreign_key_list`
reported no declared foreign keys in any table. These counts describe the
development database only; a packaged app uses
`%USERPROFILE%/InvoiceApp/data/invoices.db` and must be audited separately
before migration.

Observed columns from `PRAGMA table_info`:

| Table | Column | SQLite type | Not null | Default / key |
|---|---|---|---|---|
| `users` | `id` | INTEGER | No | Primary key, autoincrement |
| `users` | `username` | TEXT | Yes | Unique |
| `users` | `password_hash` | TEXT | Yes | — |
| `users` | `created_at` | TEXT | No | `CURRENT_TIMESTAMP` |
| `clients` | `id` | INTEGER | No | Primary key, autoincrement |
| `clients` | `company_name` | TEXT | No | — |
| `clients` | `contact_person` | TEXT | No | — |
| `clients` | `email` | TEXT | No | — |
| `clients` | `phone` | TEXT | No | — |
| `clients` | `address` | TEXT | No | — |
| `clients` | `user_id` | INTEGER | No | — |
| `company` | `id` | INTEGER | No | Primary key |
| `company` | `name` | TEXT | No | — |
| `company` | `address` | TEXT | No | — |
| `company` | `email` | TEXT | No | — |
| `company` | `phone` | TEXT | No | — |
| `company` | `bank_info_1` | TEXT | No | — |
| `company` | `bank_info_2` | TEXT | No | — |
| `invoices` | `id` | INTEGER | No | Primary key, autoincrement |
| `invoices` | `invoice_number` | TEXT | No | — |
| `invoices` | `client_id` | INTEGER | No | — |
| `invoices` | `status` | TEXT | No | — |
| `invoices` | `invoice_date` | TEXT | No | — |
| `invoices` | `subtotal` | REAL | No | — |
| `invoices` | `notes` | TEXT | No | — |
| `invoices` | `project` | TEXT | No | — |
| `invoices` | `created_at` | TEXT | No | — |
| `invoices` | `advance_paid_at` | TEXT | No | — |
| `invoices` | `paid_at` | TEXT | No | — |
| `invoices` | `user_id` | INTEGER | No | — |
| `invoices` | `advance_required` | INTEGER | No | `1` |
| `invoice_items` | `id` | INTEGER | No | Primary key, autoincrement |
| `invoice_items` | `invoice_id` | INTEGER | No | — |
| `invoice_items` | `title` | TEXT | No | — |
| `invoice_items` | `description` | TEXT | No | — |
| `invoice_items` | `quantity` | INTEGER | No | — |
| `invoice_items` | `unit_price` | REAL | No | — |
| `invoice_items` | `total` | REAL | No | — |

SQLite reports `notnull = 0` for all columns except `users.username` and
`users.password_hash`; integer primary keys are reported as primary keys.
Although the current source's initial `CREATE TABLE` for `clients` and
`invoices` declares `user_id INTEGER NOT NULL`, this inspected database has
nullable `user_id` columns and no declared foreign keys.

### Schema history visible in `backend/db.js`

- `clients.company_name` is added to older databases when missing.
- `company.bank_info_1` and `company.bank_info_2` are added when missing.
- `invoices.project`, `created_at`, `paid_at`, `advance_paid_at`, and
  `advance_required` are added when missing.
- The code creates tables at application startup rather than using a
  versioned migration system.
- The code inserts the default `master` account when the users table is empty.
- No line-item position column exists. The item `id` can provide a migration
  ordering, but current item queries do not explicitly use `ORDER BY`.
- In the inspected dev database, all stored invoice/item amounts have at most
  two decimal places; the observed range was 7.50 to 1,600.00. Verify this
  again against the source before converting each amount to `DECIMAL(12,2)`.
- The source declares `invoice_items.quantity` as `INTEGER`, but one inspected
  row is stored as the real value `5.5`. The target uses `DECIMAL(12,4)` so
  fractional quantities are preserved rather than truncated.

## Migration notes

1. The user confirmed `resources/invoices.db` as the authoritative migration
   source. If a packaged database is later selected instead, repeat the audit
   against that file before migrating.
2. Preserve IDs, invoice item ordering, hashes, timestamps, status values, and
   numeric amounts unless the user approves an explicit normalization rule.
3. Target decision: company details will be per-user. The inspected dev source
   has one user and one shared company row, so that row maps to that user's
   company profile.
4. The new API should require authentication and enforce ownership for every
   user-owned invoice/client operation, including preview, PDF, statistics,
   import/export, and deletion. Current endpoint behavior is not a security
   contract to preserve.
5. The legacy API allows open registration and the source schema has no roles.
   The selected target policy is admin-only user creation; Phase 3 must add an
   admin role and restrict account creation accordingly.
6. The selected legacy-account policy is to require a password change at first
   login. Preserve the existing account and its data; set the reset requirement
   during migration rather than deleting the account.

### Phase 2 migration tools

- `node tools/migrate-sqlite-to-mysql.js` reads the confirmed development
  database and creates `database/dp_invoices_full.sql`. Use `--source`,
  `--output`, or `--force` to override the defaults.
- The dump contains user and customer records, including password hashes. It
  is ignored by Git and must be imported into an empty MySQL/MariaDB database.
- Text values, including empty strings, are preserved. Dates are converted to
  MySQL date/time types; invoice-item order is assigned by ascending legacy
  item ID. The legacy shared company row is copied for each user in the target
  schema.
- After importing, set `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DATABASE`,
  `MYSQL_USER`, and `MYSQL_PASSWORD` as needed, then run
  `node tools/verify-migration.js`. It checks row counts, full user/client/
  company rows, amount sums, and up to ten random invoices with their ordered
  items.
- `npm run test:migration` runs the offline tests for decimal, timestamp,
  escaping, company mapping, and item ordering behavior.
- The generated dump has been imported into the local `dp_invoices` database.
  The verifier passed for all five table counts, full user/client/company
  comparisons, both amount sums, and ten invoice/item spot checks.

## Phase 3 PHP API

The replacement API is implemented in `api/`; the Express backend remains in
place for the old app. Configure `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`,
and `APP_SECRET` in the PHP environment or edit `api/config.php`. The secret
must be at least 32 characters and must not be the template value. PDO uses
prepared statements, JSON errors use the `{ "error": "..." }` shape, and
sessions use HTTP-only, SameSite=Lax cookies with Secure enabled on HTTPS.
Login failures are rate-limited per username/IP using a lock-protected file
outside the web root.

Before using the new API with a database imported from the earlier Phase 2
schema, import `database/phase3-account-migration.sql` into that database.
Fresh imports of `database/dp_invoices_full.sql` already include these fields.
The first user is an administrator; the legacy `master` account is also made
an administrator and is required to change its password. New admin-created
users receive the `user` role and must change their temporary password at
first login. `POST /auth/register` is disabled; admin-only creation uses
`GET /auth/users` and `POST /auth/users`.

The target `users` table adds `role` (`admin` or `user`) and
`must_change_password` to the legacy columns. The role/account policy is
preserved by the updated SQLite dump generator.

The PHP API implements the auth, clients, company, invoice, preview, stats,
CSV export, and CME rates routes listed above. Client, invoice, preview, PDF,
stats, company and CSV operations require a signed-in user and restrict
records to that user's ID. A required password change gates all app APIs other
than auth/me, auth/update, and auth/logout. Invoice totals and payment states
are calculated in `api/lib/invoices.php` and shared by dashboard statistics
and preview.

PDF generation uses Dompdf (`api/lib/invoice_render.php`), sharing the HTML
builder with the preview. Setup: run `composer install` in `api/` (`vendor/` is
gitignored) and enable the PHP `mbstring` and `gd` extensions. The old SQLite database management endpoints are not implemented in
the replacement API yet; database management is Phase 5.

Offline API checks:

- `php -d extension=php_pdo_mysql.dll api/tests/invoice_calculation_test.php`
- `php -d extension=php_pdo_mysql.dll api/tests/auth_helpers_test.php`
- `npm run test:migration`
- `npm run build`

Full MySQL-backed CRUD and ownership tests require a running MySQL/MariaDB
service and a database imported using the current schema.

## Phase 5: database backup/restore (admin only)

- `GET /database/status`, `POST /database/restart`, `GET /database/export` (streams a pure-PHP .sql dump), `POST /database/import` (multipart field `database`, .sql, 25 MB max, also limited by PHP `upload_max_filesize`), `GET /database/backups`, `POST /database/backups/use` `{filename}`, `POST /database/backups/delete-all`.
- Imports are validated before touching the DB (only DROP/CREATE/ALTER/INSERT/SET on the five app tables), a safety backup is saved to `storage/backups/` (override with `BACKUP_DIR`; protected by `.htaccess`), and any failure rolls back to it. DDL is not transactional in MySQL, so the safety backup is the rollback mechanism.

## Frontend (Phase 6)

React + Tailwind CSS (dark default, light toggle). Routing uses HashRouter, so URLs look like `/#/invoices`. After installing Tailwind, restart the dev server (`npm start --prefix frontend`).

## Legacy code removed (Phase 10)

The sections above describe the old Express/SQLite app, which was used as the migration baseline. That code (ackend/, electron/, start.bat) has been removed; it remains in git history before commit of Phase 10 and in the original esources/invoices.db.
