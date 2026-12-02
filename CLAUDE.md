# Lookthrough (prototype)

Spec: `BUILD_PROMPT.md` is the source of truth. Decisions log: `DECISIONS.md`.

## Commands
- `pnpm dev` (web), `pnpm dev:all` (web + optional Python CAS service)
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (Vitest), `pnpm test:e2e` (Playwright, needs a running build), `pnpm build`
- `pnpm db:generate` (drizzle-kit), `pnpm db:migrate`, `pnpm db:seed`, `pnpm db:reset`
- `pnpm jobs:watch` (node-cron schedules), `pnpm jobs:run <job>`

## Architecture
- Next.js 16 App Router, `proxy.ts` (not middleware), `cacheComponents` off.
- Drizzle + postgres-js against Supabase Postgres. User-scoped reads go through `withUser()` in `lib/db/client.ts` (sets role `authenticated` + JWT claims so RLS applies). Jobs and seed use the raw connection.
- `lib/engine` is pure functions over plain arrays. DB access lives in `lib/db/queries`.
- Every LLM narrative passes `lib/compliance/guard.ts`; template fallback when no key or on a second block.

## Rules
- No em dashes or en dashes in UI copy, prompts or templates (test enforces it).
- No advice language in generated text (see `lib/compliance/banned-patterns.ts`).
- Never hardcode secrets; add new env vars to `.env.example`.
