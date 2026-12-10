// Apply every db/migrations/*.sql file to Neon, in filename order.
// Usage: node --env-file=.env.local scripts/db-init.mjs
//
// - Tracks applied files in the schema_migrations ledger; already-applied
//   files are skipped on re-run.
// - Splits statements with a quote/dollar-quote/comment-aware scanner, so a
//   `;` inside a string literal, DO $$ block or function body never splits a
//   statement mid-way (the previous naive split did).
// - Each file runs statement-by-statement; the ledger row is written only
//   after every statement in that file succeeds, so a failure leaves the file
//   unrecorded and it is retried on the next run.
import { readFile, readdir } from "node:fs/promises";
import { neon } from "@neondatabase/serverless";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env.local and add your Neon URL.");
  process.exit(1);
}

/** Split SQL into statements, dropping comments, honouring quotes/$$ blocks. */
function splitStatements(schema) {
  const statements = [];
  let current = "";
  let index = 0;
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;
  let dollarTag = null;

  while (index < schema.length) {
    const char = schema[index];
    const next = schema[index + 1];

    if (inLineComment) {
      if (char === "\n") {
        inLineComment = false;
        current += char;
      }
      index += 1;
      continue;
    }
    if (inBlockComment) {
      if (char === "*" && next === "/") {
        inBlockComment = false;
        current += " ";
        index += 2;
        continue;
      }
      index += 1;
      continue;
    }
    if (dollarTag) {
      if (schema.startsWith(dollarTag, index)) {
        current += dollarTag;
        index += dollarTag.length;
        dollarTag = null;
        continue;
      }
      current += char;
      index += 1;
      continue;
    }
    if (inSingle) {
      current += char;
      if (char === "'" && next === "'") {
        current += next;
        index += 2;
        continue;
      }
      if (char === "'") inSingle = false;
      index += 1;
      continue;
    }
    if (inDouble) {
      current += char;
      if (char === '"') inDouble = false;
      index += 1;
      continue;
    }

    if (char === "-" && next === "-") {
      inLineComment = true;
      index += 2;
      continue;
    }
    if (char === "/" && next === "*") {
      inBlockComment = true;
      index += 2;
      continue;
    }
    if (char === "'") {
      inSingle = true;
      current += char;
      index += 1;
      continue;
    }
    if (char === '"') {
      inDouble = true;
      current += char;
      index += 1;
      continue;
    }
    if (char === "$") {
      const match = schema.slice(index).match(/^\$[A-Za-z_0-9]*\$/);
      if (match) {
        dollarTag = match[0];
        current += dollarTag;
        index += dollarTag.length;
        continue;
      }
    }
    if (char === ";") {
      const statement = current.trim();
      if (statement) statements.push(statement);
      current = "";
      index += 1;
      continue;
    }
    current += char;
    index += 1;
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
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

await sql.query(
  `CREATE TABLE IF NOT EXISTS schema_migrations (
     filename TEXT PRIMARY KEY,
     applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  [],
);
const appliedRows = await sql.query(`SELECT filename FROM schema_migrations`, []);
const applied = new Set(appliedRows.map((row) => row.filename));

let appliedCount = 0;
let statementCount = 0;
for (const file of files) {
  if (applied.has(file)) {
    console.log(`Skipped ${file} (already applied).`);
    continue;
  }
  const schema = await readFile(new URL(file, migrationsDir), "utf8");
  const statements = splitStatements(schema);
  for (const statement of statements) {
    await sql.query(statement, []);
    statementCount += 1;
  }
  await sql.query(`INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING`, [file]);
  appliedCount += 1;
  console.log(`Applied ${file} (${statements.length} statements).`);
}

if (!appliedCount) {
  console.log("All migrations were already applied; nothing to do.");
} else {
  console.log(`Applied ${statementCount} SQL statements from ${appliedCount} migration file(s) to Neon.`);
}
