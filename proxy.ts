import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicDemoEnabled } from "@/lib/auth/demo";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const cacheHeaders = new Headers();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookies, headers) => {
          for (const { name, value } of cookies) request.cookies.set(name, value);
          const previous = response.cookies.getAll();
          response = NextResponse.next({ request });
          for (const cookie of previous) response.cookies.set(cookie);
          for (const { name, value, options } of cookies) response.cookies.set(name, value, options);
          for (const [name, value] of Object.entries(headers)) cacheHeaders.set(name, value);
        },
      },
    },
  );
  const { data } = await supabase.auth.getClaims();
  cacheHeaders.forEach((value, name) => response.headers.set(name, value));
  if (data?.claims.sub) return response;

  const path = request.nextUrl.pathname;
  const guestEntry = publicDemoEnabled() && request.method === "GET" && (path === "/app" || path.startsWith("/app/"));
  const destination = new URL(guestEntry ? "/demo" : "/login", request.url);
  if (guestEntry) destination.searchParams.set("next", path + request.nextUrl.search);
  const redirect = NextResponse.redirect(destination);
  if (guestEntry) redirect.headers.set("Cache-Control", "private, no-store");
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  cacheHeaders.forEach((value, name) => redirect.headers.set(name, value));
  return redirect;
}

export const config = { matcher: ["/app/:path*", "/admin/:path*", "/onboarding"] };
