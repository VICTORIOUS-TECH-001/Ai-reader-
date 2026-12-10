// Apply every db/migrations/*.sql file to Neon, in filename order.
// Usage: node --env-file=.env.local scripts/db-init.mjs
import { readFile, readdir } from "node:fs/promises";
import { neon } from "@neondatabase/serverless";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env.local and add your Neon URL.");
  process.exit(1);
}

const sql = neon(connectionString);
const migrationsDir = new URL("../db/migrations/", import.meta.url);
const files = (await readdir(migrationsDir))
  .filter((name) => name.endsWith(".sql"))
  .sort();

if (!files.length) {
  console.error("No SQL migrations found in db/migrations/.");
  process.exit(1);
}

let applied = 0;
for (const file of files) {
  const schema = await readFile(new URL(file, migrationsDir), "utf8");
  const statements = schema
    .split(";")
    .map((statement) =>
      statement
        .split("\n")
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n")
        .trim(),
    )
    .filter(Boolean);
  for (const statement of statements) {
    await sql.query(statement, []);
    applied += 1;
  }
  console.log(`Applied ${file} (${statements.length} statements).`);
}
console.log(`Applied ${applied} SQL statements from ${files.length} migration files to Neon.`);
