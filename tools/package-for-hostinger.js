// Builds dist/public_html and dist/public_html.zip, ready to upload to Hostinger.
// Usage: node tools/package-for-hostinger.js
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const root = path.resolve(__dirname, "..");
const dist = path.join(root, "dist");
const out = path.join(dist, "public_html");
const isWin = process.platform === "win32";

function run(command, args, cwd, env = {}) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
    shell: isWin,
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) {
    throw new Error(`Command failed: ${command} ${args.join(" ")}`);
  }
}

function copy(from, to, filter) {
  fs.cpSync(from, to, { recursive: true, filter });
}

const denyAll = "Require all denied\n";

console.log("1/5 Building the frontend");
run("npm", ["run", "build"], path.join(root, "frontend"), { CI: "false" });

console.log("2/5 Assembling dist/public_html");
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
copy(path.join(root, "frontend", "build"), out);
copy(path.join(root, "deploy", "public_html.htaccess"), path.join(out, ".htaccess"));

const skipApi = new Set(["vendor", "tests"]);
copy(path.join(root, "api"), path.join(out, "api"), (src) => {
  const rel = path.relative(path.join(root, "api"), src);
  const top = rel.split(path.sep)[0];
  if (skipApi.has(top)) return false;
  if (path.basename(src) === "config.local.php") return false;
  if (/\.(js|log)$/.test(src)) return false;
  return true;
});

console.log("3/5 Copying PHP dependencies (no dev, optimized)");
fs.rmSync(path.join(out, "api", "tests"), { recursive: true, force: true });
// Run `composer install --no-dev --optimize-autoloader` in api/ before packaging.
if (!fs.existsSync(path.join(root, "api", "vendor", "autoload.php"))) {
  throw new Error("api/vendor is missing. Run `composer install` in api/ first.");
}
copy(path.join(root, "api", "vendor"), path.join(out, "api", "vendor"));

for (const dir of ["lib", "vendor"]) {
  fs.writeFileSync(path.join(out, "api", dir, ".htaccess"), denyAll);
}
fs.mkdirSync(path.join(out, "storage", "backups"), { recursive: true });
fs.writeFileSync(path.join(out, "storage", ".htaccess"), denyAll);

console.log("4/5 Adding the browser installer");
copy(path.join(root, "deploy", "install"), path.join(out, "install"));
copy(path.join(root, "database", "schema.sql"), path.join(out, "install", "schema.sql"));
// The global .htaccess blocks *.sql, so the installer folder lets PHP read its own file only.

console.log("5/5 Creating dist/public_html.zip");
const zip = path.join(dist, "public_html.zip");
if (isWin) {
  run("tar", ["-a", "-c", "-f", zip, "-C", out, "."], root);
} else {
  run("zip", ["-r", "-q", zip, "."], out);
}

console.log(`\nDone.\n  Folder: ${out}\n  Zip:    ${zip}`);
