# Deploying DP Invoices to Hostinger

This guide is for shared hosting (hPanel) and needs no terminal. You upload one zip, create a database, and open a web page.

## What you need

- A Hostinger plan with PHP and MySQL, and a domain pointing to it.
- `public_html.zip`. It is built on your computer (see "Building the zip" at the bottom).
- Optional: `database/dp_invoices_full.sql`, only if you want to bring over your existing invoices. It contains private data, so never share it or commit it.

Choose one setup path:

- **Path A: Fresh start.** Use the browser installer. It creates the tables and your admin login.
- **Path B: Bring your existing data.** Import `dp_invoices_full.sql` in phpMyAdmin and create the config file by hand.

## Step 1: Create the database (hPanel)

1. hPanel -> **Databases -> MySQL Databases**.
2. Create a database, a database user and a password.
3. Write down the **database name**, **user** and **password**. Hostinger adds a prefix, for example `u123456789_dpinvoices`. Use the full prefixed names everywhere.
4. The database host is almost always `localhost`.

## Step 2: Set PHP

1. hPanel -> **Advanced -> PHP Configuration**.
2. Choose **PHP 8.1 or newer** (8.3 is a good choice).
3. On the **PHP extensions** tab, make sure these are ticked: `pdo_mysql`, `mbstring`, `gd`, `fileinfo`, `openssl`.
4. On the **PHP options** tab, check `upload_max_filesize` and `post_max_size`. Database imports through the app are limited by these. Raise them if your backups are bigger than the limit.

## Step 3: Upload the app

1. hPanel -> **Files -> File Manager** -> open `public_html`. Delete the default `index.php`, `default.php` or similar placeholder if present.
2. Upload `public_html.zip` into `public_html`, right-click it and choose **Extract**. Extract into `public_html` itself (not a subfolder), so that `index.html`, `api/` and `install/` sit directly inside it.
3. Click the **Settings** button in File Manager and tick **Show hidden files**. Confirm that `.htaccess` is present in `public_html`. The app's security depends on it.
4. Delete `public_html.zip` from the server.

The app must live at the root of a domain or subdomain (for example `https://invoices.example.com`), not in a subfolder.

**Using a subdomain with a custom folder:** in hPanel -> **Domains -> Subdomains**, create the subdomain and set its document root to the folder you want, for example `public_html/dp-invoices/public`. Then extract the zip into that folder (instead of `public_html`) so `index.html`, `api/` and `.htaccess` sit directly inside it. All other steps are the same. If the folder is inside your main domain's `public_html`, its files are also reachable through the main domain's address; `.htaccess` still blocks the private ones, but the app only works on the subdomain. A folder outside `public_html` is cleaner if Hostinger allows it.

## Step 4A: Fresh start with the installer

1. Open `https://your-domain/install/`.
2. Fill in the database host, name, user and password from Step 1, then choose an admin username and a password of at least 8 characters.
3. Click **Install**. It creates the tables, your admin user and `api/config.local.php` (with a random secret).
4. **Delete the `install` folder** in File Manager. The installer refuses to run a second time, but it should not stay on the server.
5. Go to Step 5.

## Step 4B: Bring your existing data

1. hPanel -> **Databases -> phpMyAdmin** -> open your database -> **Import**.
2. Choose `dp_invoices_full.sql` and import it. If the file is too large, ask Hostinger support to raise the limit, or split it.
3. In File Manager, open `public_html/api/`, copy `config.local.example.php` to `config.local.php` and edit it:
   - `host`, `name`, `user`, `password`: the values from Step 1.
   - `app_secret`: a long random string of at least 32 characters.
   - `debug`: keep `false`.
4. Delete the whole `install` folder. The installer cannot be used with an already-filled database anyway.
5. Your old logins keep working. The legacy `master` account is forced to choose a new password on its first login.

## Step 5: Turn on HTTPS

1. hPanel -> **Security -> SSL** and install the free certificate for your domain.
2. In `public_html/.htaccess`, remove the `#` from the three lines under `Force HTTPS`:

   ```
   RewriteCond %{HTTPS} off
   RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
   ```

   Keep `RewriteEngine On` above them.

## Step 6: First login and smoke test

1. Open your domain and log in.
2. Change the default or temporary password right away (Settings -> Account).
3. Check each item:
   - [ ] Dashboard loads and shows your numbers.
   - [ ] Company: save your company details.
   - [ ] Clients: add a client.
   - [ ] Invoices: create an invoice and open its preview.
   - [ ] Download the PDF and check that it is one A4 page with correct totals.
   - [ ] Change an invoice's status to Advance, then Paid.
   - [ ] Export the invoices as CSV.
   - [ ] Settings -> Data (admin only): export a database backup.
   - [ ] Visit `https://your-domain/api/config.php`. It must show "Forbidden" (403), not code.
   - [ ] Visit `https://your-domain/storage/`. It must show "Forbidden".
4. Admins create other accounts under **Users**. New users must change their password on first login.

## Backups and restore

- **Settings -> Data -> Export** downloads a `.sql` backup. Do this regularly and keep copies off the server.
- **Settings -> Data -> Import** restores a `.sql` file (`.sql` only). Before an import the app saves a safety backup in `storage/backups/`. If the import fails, it rolls back to that backup automatically.
- You can also restore through hPanel -> phpMyAdmin -> **Import**.

## Updating the app later

1. Back up the database first.
2. Build a new `public_html.zip`.
3. Upload and extract it over the old files. Do **not** delete `api/config.local.php` and `storage/`, because they hold your settings and backups. The zip does not contain `config.local.php`, so extracting does not overwrite it.
4. Do not re-upload the `install` folder.

## Troubleshooting

| Problem | Likely cause and fix |
| --- | --- |
| **Blank white page** | Wrong PHP version or a missing extension. Re-check Step 2. Make sure `index.html` is directly inside `public_html`. |
| **500 error / "Internal server error" toast** | Open `api/config.local.php` and check the database values. Check the error log under hPanel -> **Advanced -> Error logs**. To see details temporarily, set `'debug' => true`, reproduce the problem, then set it back to `false`. |
| **"Could not connect to the database"** | The name, user or password is wrong, or the prefix is missing. Hostinger names look like `u123456789_name`. Try host `localhost`. |
| **404 on `/api/...`** | `.htaccess` is missing or hidden files were not extracted. Show hidden files and check that `public_html/.htaccess` exists. The app also needs `mod_rewrite`, which Hostinger enables by default. |
| **404 after refreshing a page** | The app uses `#` in its page addresses (for example `/#/invoices`), so this should not happen. If it does, you are probably running it from a subfolder. Move it to the domain root. |
| **Login keeps returning to the login page** | HTTPS is half-configured. Make sure you open the site through the same `https://` address every time, and that SSL is active. |
| **"Too many attempts" at login** | Five failed logins lock the user and IP for 15 minutes. Wait and retry. |
| **PDF download fails or the PDF looks wrong** | Check that `gd`, `mbstring` and `fileinfo` are enabled, then raise PHP `memory_limit` to at least 256M. |
| **PDF is missing special characters** | The PDF uses built-in fonts. Characters outside Western European text may not display. |
| **Import says the file is too large or fails** | Raise `upload_max_filesize` and `post_max_size` (Step 2), or restore through phpMyAdmin instead. |
| **Installer says "already installed"** | `api/config.local.php` already exists. Delete the `install` folder. To reinstall from scratch, delete `config.local.php` and use an empty database. |
| **Installer cannot write the config** | The `api` folder is not writable. In File Manager, set its permissions to 755 (or 775), or create `config.local.php` by hand as in Step 4B. |
| **Forgot the admin password** | In phpMyAdmin, open the `users` table and delete the admin row, or ask for a hash to be set. It is simplest to restore from a backup and create a new admin. |

## Building the zip (on your computer)

You need Node.js, PHP and Composer.

```
cd api
composer install --no-dev --optimize-autoloader
cd ..
npm install --prefix frontend
npm run package
```

The result is `dist/public_html.zip` (and the folder `dist/public_html/`). `config.local.php` and private SQL dumps are never included.

## Security notes

- Never commit `api/config.local.php` or real SQL dumps.
- Use a strong admin password, and change any temporary password.
- Keep the `install` folder off the server after setup.
- Hostinger's PHP version and extension settings can be reset after a plan change, so re-check them if the site stops working.
