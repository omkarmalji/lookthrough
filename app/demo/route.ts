import { type NextRequest, NextResponse } from "next/server";
import { demoAccounts, publicDemoEnabled } from "@/lib/auth/demo";
import { createSupabaseServer } from "@/lib/supabase/server";

/**
 * Public entry to the shared sample workspace. Whoever is signed in, the visitor
 * ends up in a sample account, so this link never opens real client data.
 */
export async function GET(request: NextRequest) {
  const redirect = (destination: URL) => NextResponse.redirect(destination, {
    headers: { "Cache-Control": "private, no-store" },
  });
  const login = new URL("/login", request.url);
  if (!publicDemoEnabled()) return redirect(login);

  const destination = new URL("/app", request.url);
  const next = request.nextUrl.searchParams.get("next");
  if (next?.startsWith("/app")) {
    const target = new URL(next, request.url);
    if (target.origin === destination.origin && (target.pathname === "/app" || target.pathname.startsWith("/app/"))) {
      destination.pathname = target.pathname;
      destination.search = target.search;
    }
  }

  const mode = request.nextUrl.searchParams.get("mode") === "investor" ? "investor" : "firm";
  const account = demoAccounts[mode];
  const supabase = await createSupabaseServer();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims.email === account.email) return redirect(destination);
  // A different session (for example the private workspace) is replaced, never reused.
  if (data?.claims.sub) await supabase.auth.signOut({ scope: "local" });

  const password = process.env.DEMO_PASSWORD;
  if (password) {
    const { error } = await supabase.auth.signInWithPassword({ email: account.email, password });
    if (!error) return redirect(destination);
  }

  login.searchParams.set("error", "demo");
  return redirect(login);
}
