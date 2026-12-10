// Apply db/migrations/0001_init.sql to Neon.
// Usage: node --env-file=.env.local scripts/db-init.mjs
import { readFile } from "node:fs/promises";
import { neon } from "@neondatabase/serverless";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env.local and add your Neon URL.");
  process.exit(1);
}

const sql = neon(connectionString);
const schema = await readFile(new URL("../db/migrations/0001_init.sql", import.meta.url), "utf8");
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

let applied = 0;
for (const statement of statements) {
  await sql.query(statement, []);
  applied += 1;
}
console.log(`Applied ${applied} SQL statements to Neon.`);
