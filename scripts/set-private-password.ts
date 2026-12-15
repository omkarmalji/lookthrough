import "@/lib/env-load";
import { sql } from "drizzle-orm";
import { closeDb, getDb } from "@/lib/db/client";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { privateAccountEmail } from "@/lib/auth/demo";

/**
 * Sets the private workspace password and signs out every existing session of
 * that account. Usage: pnpm private:password "<new password>"
 * The password is taken from the command line only and is never written to disk.
 */
async function main() {
  const password = process.argv[2];
  if (!password || password.length < 8) throw new Error("Pass a password of at least 8 characters.");
  if (password === process.env.DEMO_PASSWORD) throw new Error("Use a password different from DEMO_PASSWORD.");
  const email = privateAccountEmail();
  const db = getDb();
  const [user] = await db.execute<{ id: string }>(sql`select id from auth.users where email = ${email}`);
  if (!user) throw new Error(`No account found for ${email}.`);
  const { error } = await createSupabaseAdmin().auth.admin.updateUserById(user.id, { password });
  if (error) throw new Error(`Could not update the password. Auth status: ${error.status ?? "unknown"}.`);
  const sessions = await db.execute(sql`delete from auth.sessions where user_id = ${user.id}`);
  console.log(`Password updated for ${email}. Signed out ${sessions.count ?? 0} existing sessions.`);
}

main().catch((error: unknown) => {
  console.error(`Password update failed: ${error instanceof Error && !("query" in error) ? error.message : "database error"}`);
  process.exitCode = 1;
}).finally(closeDb);
