const fs = require("fs");
const path = require("path");
const {
  buildInsertStatements,
  loadSourceData,
  parseOptions,
  prepareRows,
} = require("./migration-utils");

const root = path.resolve(__dirname, "..");
const defaultSource = path.join(root, "resources", "invoices.db");
const defaultOutput = path.join(root, "database", "dp_invoices_full.sql");

async function main() {
  const options = parseOptions(process.argv.slice(2));
  if (options.help) {
    console.log("Usage: node tools/migrate-sqlite-to-mysql.js [--source path] [--output path] [--force]");
    return;
  }

  const sourcePath = path.resolve(options.source || defaultSource);
  const outputPath = path.resolve(options.output || defaultOutput);
  if (sourcePath === outputPath) throw new Error("Source and output paths must be different");
  if (fs.existsSync(outputPath) && !options.force) {
    throw new Error(`Output already exists; pass --force to replace it: ${outputPath}`);
  }

  const source = await loadSourceData(sourcePath);
  const rows = prepareRows(source);
  const schema = fs.readFileSync(path.join(root, "database", "schema.sql"), "utf8");
  const inserts = buildInsertStatements(rows);
  const sql = [
    "-- Import into an empty MySQL/MariaDB database.",
    "-- Text values are preserved as UTF-8 hex literals; item order is stored in position.",
    schema.trimEnd(),
    "START TRANSACTION;",
    ...inserts,
    "COMMIT;",
    "",
  ].join("\n\n");

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, sql, { flag: options.force ? "w" : "wx" });
  console.log(`Wrote ${outputPath}`);
  for (const [table, tableRows] of Object.entries(rows)) {
    console.log(`${table}: ${tableRows.length} rows`);
  }
}

main().catch((error) => {
  console.error(`Migration export failed: ${error.message}`);
  process.exitCode = 1;
});
