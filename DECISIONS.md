# Decisions

One line per decision: what was chosen, and why.

- Next.js 16.5 with `cacheComponents: false`: every page is per-user and dynamic, so the classic dynamic model avoids wrapping every cookie read in Suspense.
- Route protection lives in `proxy.ts` (Next 16 renamed `middleware` to `proxy`).
- shadcn/ui with the Radix base and Nova preset, then restyled with the tokens from the build prompt.
- Tailwind v4 runs through the `@tailwindcss/turbopack` loader that create-next-app 16.5 sets up, not PostCSS.
- Database connections use the Supabase pooler (transaction pooler on 6543 for the app with `prepare: false`, session pooler on 5432 for migrations and seed) because the direct host is IPv6 only on the free tier.
- Added `DATABASE_URL_SESSION` env var for migrations and seed; it falls back to `DATABASE_URL`.
