# Changelog

## 2.2.1

- The sidebar shows the app version.

## 2.2.0

- New invoice status: Canceled. Canceled invoices stay in the list but count as neither revenue nor outstanding, and their PDF says so.
- New app icon.

## 2.1.1

- The logo has a new filename, so browsers no longer show the cached React logo after an update.

## 2.1.0

### Security
- Changing a password signs out the user's other sessions. Role changes and deleted accounts take effect on the next request.
- Sessions end after 8 hours without activity.
- Admins can reset a user's password from the Users page.
- Failed logins are also limited per IP address, and login timing no longer reveals which usernames exist.
- Security headers on the API and the app, and HTTPS by default on the live site.
- CSV files made in the browser neutralise spreadsheet formulas, as the API already did.
- Updated axios, react-router and other packages with known vulnerabilities.

### Fixed
- Clients with invoices can no longer be deleted. Before, their invoices silently lost the client.
- Deleting an invoice no longer causes the next one to reuse an existing invoice number.
- The daily CME rate refreshes every day instead of only on the first visit.

### Changed
- UI polish: the DP logo, one icon size, quieter status markers, and a chart that highlights the current month.

## 2.0.0

Migrated from Electron/Node/Express/SQLite to PHP/MySQL for shared hosting.

### Added
- PHP API (`api/`) with per-user data isolation, admin-only account creation and forced password change.
- Dompdf A4 PDF invoices, CSV exports, and admin database export/import/backup restore.
- Tailwind CSS UI redesign with dark and light themes and a responsive layout.
- Hostinger packaging (`npm run package`), `.htaccess` hardening and a one-time browser installer.
- `DEPLOY.md` guide, PHP tests and React tests for the invoice form.

### Changed
- Frontend uses relative `/api` URLs and HashRouter.
- Money is calculated on the server in exact cents.

### Removed
- Electron, the Node/Express backend, Puppeteer/Chromium PDFs, SQLite storage and `start.bat`. The original SQLite file stays in `resources/` (gitignored); `tools/` keeps the one-time migration scripts.
- The default `master/master` login. Migrated accounts must change their password on first login.

## 1.0.1 and earlier

Legacy Electron desktop app. See git history.
