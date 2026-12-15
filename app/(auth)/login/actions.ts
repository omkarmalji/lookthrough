"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { flags } from "@/lib/env";
import { demoAccounts, privateAccountEmail } from "@/lib/auth/demo";
import { createSupabaseServer } from "@/lib/supabase/server";

/** Password only signs into the private workspace; an email signs into any other account. */
export async function signIn(form: FormData) {
  const email = String(form.get("email") ?? "").trim();
  const credentials = z.object({ email: z.email(), password: z.string().min(1).max(256) }).safeParse({
    email: email || privateAccountEmail(), password: form.get("password"),
  });
  if (!credentials.success) redirect("/login?error=credentials");
  const supabase = await createSupabaseServer();
  const { error } = await supabase.auth.signInWithPassword(credentials.data);
  if (error) redirect("/login?error=credentials");
  redirect("/app");
}

export async function signInDemo(mode: "firm" | "investor") {
  if (!flags.demoMode() || (mode !== "firm" && mode !== "investor")) redirect("/login");
  const password = process.env.DEMO_PASSWORD;
  if (!password) redirect("/login?error=demo");
  const supabase = await createSupabaseServer();
  const { error } = await supabase.auth.signInWithPassword({ email: demoAccounts[mode].email, password });
  if (error) redirect("/login?error=demo");
  redirect("/app");
}

export async function signOut() {
  const supabase = await createSupabaseServer();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
