import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

const globalForDb = globalThis as unknown as { __pg?: postgres.Sql; __db?: Db };

function connectionString(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Missing env var DATABASE_URL. Add it to .env.local (see .env.example).");
  return url;
}

/**
 * Raw connection (table owner, bypasses RLS). Use only in jobs, seed scripts and
 * server actions after an explicit permission check.
 */
export function getDb(): Db {
  if (!globalForDb.__db) {
    globalForDb.__pg = postgres(connectionString(), {
      prepare: false, // required by the Supabase transaction pooler
      max: Number(process.env.DB_POOL_MAX ?? 5),
      idle_timeout: 20,
      onnotice: () => {},
    });
    globalForDb.__db = drizzle(globalForDb.__pg, { schema });
  }
  return globalForDb.__db;
}

export async function closeDb() {
  await globalForDb.__pg?.end({ timeout: 5 });
  globalForDb.__pg = undefined;
  globalForDb.__db = undefined;
}

/**
 * Run queries as a signed-in Supabase user so Row Level Security applies,
 * exactly as PostgREST would: role `authenticated` plus JWT claims for auth.uid().
 */
export async function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: "authenticated" })}, true)`,
    );
    await tx.execute(sql`set local role authenticated`);
    return fn(tx);
  });
}
