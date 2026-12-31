import "dotenv/config";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be configured before running this migration.");
}

const migrationPath = fileURLToPath(
  new URL("../drizzle/0000_capsule_drafts.sql", import.meta.url)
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
  console.log("Capsule draft migration applied successfully.");
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  console.error("Capsule draft migration failed and was rolled back:", error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
