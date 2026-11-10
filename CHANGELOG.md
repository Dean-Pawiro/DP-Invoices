# Changelog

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
