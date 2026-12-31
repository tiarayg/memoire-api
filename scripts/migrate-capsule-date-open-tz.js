import "dotenv/config";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be configured before running this migration.");
}

const migrationPath = fileURLToPath(
  new URL("../drizzle/0001_capsule_date_open_timestamptz.sql", import.meta.url)
);
const migrationSql = await readFile(migrationPath, "utf8");
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 10_000,
});

try {
  await client.connect();
  await client.query("BEGIN");
  await client.query(migrationSql);
  await client.query("COMMIT");
  console.log("Capsule date_open timestamptz migration applied successfully.");
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  console.error(
    "Capsule date_open timestamptz migration failed and was rolled back:",
    error.message
  );
  process.exitCode = 1;
} finally {
  await client.end();
}
