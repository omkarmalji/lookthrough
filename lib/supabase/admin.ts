import { createClient } from "@supabase/supabase-js";

/** Service role client for jobs, seed and admin-only server actions. Never import in client code. */
export function createSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing Supabase service role env vars.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
