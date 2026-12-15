# DP-Invoices

A multi-user web app for managing clients, invoices and PDF invoices. It runs on ordinary PHP/MySQL shared hosting (built for Hostinger) and was migrated from an Electron/Node/SQLite desktop app.

## Features
- Login with per-user data isolation: each user only sees their own company profile, clients and invoices.
- Admin-only account creation and password reset; new accounts must change their password on first login.
- Invoices with live totals and statuses: Unpaid, Advance (50% deposit), Paid and Canceled.
- A4 PDF invoices (Dompdf) and an HTML preview.
- Dashboard with revenue, outstanding amounts, a 12-month chart and the daily CME USD/EUR rate.
- CSV export for invoices and clients.
- Admin database export, import and restore from backups.
- Responsive Tailwind UI with dark (default) and light themes.

## Architecture
| Part | Technology |
| --- | --- |
| Frontend | React 19 (Create React App), Tailwind CSS, HashRouter (URLs look like `/#/invoices`) |
| API | Plain PHP 8.1+ (`api/index.php` router, PDO prepared statements, sessions) |
| Database | MySQL / MariaDB (`database/schema.sql`) |
| PDF | Dompdf (`composer` dependency in `api/`) |
| Hosting build | `npm run package` produces `dist/public_html.zip` |

## Project structure
- `frontend/` React app.
- `api/` PHP API: `index.php` (routes), `lib/` (logic), `tests/` (PHP tests), `config.php`.
- `database/` `schema.sql` and migration helper SQL. `dp_invoices_full.sql` (your real data) is gitignored.
- `deploy/` `.htaccess` and the browser installer that get copied into the build.
- `tools/` packaging script and the one-time SQLite-to-MySQL migration scripts.
- `docs/API_MAP.md` notes on the API and the migration.
- `DEPLOY.md` step-by-step Hostinger guide.

## Local development
You need PHP 8.1+ (with `pdo_mysql`, `mbstring`, `gd`, `fileinfo`, `openssl`), Composer, Node.js and a MySQL/MariaDB server.

1. Create a database (for example `dp_invoices`) and import `database/schema.sql`, or import a full dump.
2. Install dependencies:
   ```
   cd api
   composer install
   cd ..
   npm install
   ```
3. Start the API (PowerShell; adjust the DB values and port to your setup):
   ```
   $env:APP_SECRET='a-long-random-string-of-32-or-more-chars'
   $env:DB_HOST='127.0.0.1'; $env:DB_PORT='3306'
   php -S localhost:5000 -t . api/index.php
   ```
   Database settings come from `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, or from `api/config.local.php` (see `api/config.local.example.php`).
4. Start the frontend: `npm run dev`, then open http://localhost:3000. It proxies API calls to port 5000.

If Tailwind or its config changes, restart the dev server.

## Tests
- PHP: `php -d extension=mbstring api/tests/auth_helpers_test.php` (likewise `database_admin_test.php` and `invoice_calculation_test.php`).
- React: `npm test --prefix frontend -- --watchAll=false`
- Migration helpers: `npm run test:migration`

## Build and deploy
1. `cd api && composer install --no-dev --optimize-autoloader`
2. `npm run package`
3. Upload `dist/public_html.zip` and follow [DEPLOY.md](DEPLOY.md).

## Security notes
- Sessions end after 8 hours without activity (`session_idle_seconds` in `api/config.php`). Changing or resetting a password signs out the user's other sessions.
- Logins are limited to 5 failures per username and 20 per IP address every 15 minutes.
- The API and the bundled `.htaccess` send a Content-Security-Policy and other security headers, and redirect to HTTPS.
- There is no default user. The first admin is created by the browser installer (`/install/`, delete the folder afterwards) or comes from your migrated data.
- A migrated legacy `master` account is forced to choose a new password on first login. Change any temporary password.
- Never commit `api/config.local.php` or SQL dumps that contain real data.
- Invoice amounts are stored as exact decimals and calculated on the server.

## Invoice calculation
- **Unpaid**: nothing received, remaining = total.
- **Advance**: 50% deposit received, remaining = 50%.
- **Paid**: fully paid, remaining = 0.
- **Canceled**: kept on record, but counts as neither revenue nor outstanding.

## License
See [LICENSE](LICENSE).
