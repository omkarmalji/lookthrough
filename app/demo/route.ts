import { type NextRequest, NextResponse } from "next/server";
import { demoAccounts, publicDemoEnabled } from "@/lib/auth/demo";
import { createSupabaseServer } from "@/lib/supabase/server";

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

  const supabase = await createSupabaseServer();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims.sub) return redirect(destination);

  const password = process.env.DEMO_PASSWORD;
  if (password) {
    const mode = request.nextUrl.searchParams.get("mode") === "investor" ? "investor" : "firm";
    const { error } = await supabase.auth.signInWithPassword({ email: demoAccounts[mode].email, password });
    if (!error) return redirect(destination);
  }

  login.searchParams.set("error", "demo");
  return redirect(login);
}
