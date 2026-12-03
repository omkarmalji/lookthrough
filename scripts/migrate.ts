// Applies drizzle migrations. `--reset` drops every app table first (demo databases only).
import "../lib/env-load";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";

const RESET_SQL = `
DROP SCHEMA IF EXISTS drizzle CASCADE;
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON SCHEMA public TO postgres, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO postgres, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres, anon, authenticated, service_role;
`;

async function main() {
  const url = process.env.DATABASE_URL_SESSION || process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL_SESSION (session pooler) or DATABASE_URL in .env.local");
  const client = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    if (process.argv.includes("--reset")) {
      console.log("Resetting public schema...");
      await client.unsafe(RESET_SQL);
    }
    await migrate(drizzle(client), { migrationsFolder: "drizzle" });
    console.log("Migrations applied.");
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  const rawCode: unknown = e?.code ?? e?.cause?.code;
  const code = typeof rawCode === "string" && /^[A-Z0-9_]{3,30}$/.test(rawCode) ? ` (${rawCode})` : "";
  console.error(`Migration failed${code}. Check database connection settings and permissions.`);
  process.exit(1);
});
