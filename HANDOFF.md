# Handoff: build state for the Lookthrough prototype

Spec: `BUILD_PROMPT.md` (source of truth). Also read `CLAUDE.md` and `DECISIONS.md` before starting.

## Done (committed, all checks green)
- Phase 1 scaffold: Next.js 16.5 (App Router, `proxy.ts` not middleware, `cacheComponents: false`), Tailwind v4 via `@tailwindcss/turbopack` loader (no PostCSS), shadcn (radix, nova) restyled with tokens in `app/globals.css`, fonts Geist / Geist Mono / Newsreader in `app/layout.tsx`, Vitest (`vitest.config.mts`), Playwright config, `.env.example`, `DECISIONS.md`.
  - Next 16 docs are bundled at `node_modules/next/dist/docs/`. Read them before using unfamiliar APIs.
- Phase 2 DB: `lib/db/schema.ts` (all tables in spec section 5, plus `instruments.owner_org_id`, `events.created_by_org_id`, `events.severity_reason`, `impact_cards.seen_at/pinned`, `orgs.is_demo`, `macro_series.factor_slug`, `llm_audit_log.fallback_used`). Migrations in `drizzle/`: `0000_extensions.sql` (custom), `0001_schema.sql` (generated), `0002_rls.sql` (custom: RLS, `is_org_member()` etc, trigram indexes). `lib/db/client.ts` has `getDb()` (raw, bypasses RLS) and `withUser(userId, fn)` (sets role authenticated + JWT claims so RLS applies). `lib/supabase/{server,browser,admin}.ts`. `scripts/migrate.ts` (`pnpm db:migrate`, `--reset`).
  - When the schema changes: edit `schema.ts`, run `pnpm db:generate`, never hand-edit generated SQL.
- RLS test against PGlite (no Docker): `tests/helpers/pglite.ts`, `tests/unit/rls.test.ts`. Passing.
- Phase 5 (partial): `lib/format/money.ts`, `lib/format/dates.ts` with tests.
- Phase 6 engine (pure functions, no DB): `lib/engine/{types,lookthrough,exposure,matching,analogues,severity}.ts`, with tests in `tests/unit/engine.test.ts`.
- Phase 7 (partial): `lib/compliance/{banned-patterns,guard,disclaimer}.ts` + `tests/unit/guard.test.ts`.

## In progress (written, NOT yet typechecked or committed)
- `lib/llm/client.ts` (`generateStructured` uses `client.messages.parse` + `zodOutputFormat` from `@anthropic-ai/sdk/helpers/zod`; structured outputs, NOT forced tool_choice, which returns 400 on Sonnet 5.5). Returns null when no `ANTHROPIC_API_KEY`.
- `lib/llm/schemas.ts` (ImpactCardBody, CardNarrative, EventClassification, ConstituentExtraction, ClientNoteDraft, TagSuggestion). No min/max on LLM-facing schemas; clamp in code.
- `lib/llm/prompts/{shared,card,classify,extract,note,tag}.ts` with PROMPT_VERSION constants.

## Next steps, in order
1. `lib/llm/templates.ts`: neutral template card narrative and note (used when no LLM key, on refusal/error, or after a second guard block). Templates must look good: the demo runs without an LLM key.
2. `lib/llm/narrate.ts`: `guardedGenerate({ purpose, orgId, model, promptVersion, input, generate(strict), template, audit })`: strip dashes, `guard.checkFields`, regenerate once with strict prompt, then template fallback. Audit every check through an injectable sink; default sink inserts into `llm_audit_log` (`lib/llm/audit.ts`, sha256 input hash). Unit test: a fake generator returning "investors should consider selling" twice gives `fallbackUsed: true` and the audit sink records `passed: false` with blocked terms (acceptance criterion).
3. `lib/llm/cards.ts`: build full `ImpactCardBody` from engine results + narrative + `DISCLAIMER`.
4. Commit. Then phase 3 (auth: login page with demo buttons, `proxy.ts` guarding `/app` and `/admin`, onboarding, org creation), phase 4 (seed, spec section 15; demo users via `supabase.auth.admin.createUser({ email_confirm: true })`; seed dates relative to now), then phases 8 to 15 per spec section 14.

## Environment and constraints
- Windows, PowerShell + Git Bash, pnpm 10 (build scripts allowlisted in `pnpm-workspace.yaml`), Node 22, Python 3.12, no Docker.
- `.env.local` is fully set: Supabase URL, anon, service role, DATABASE_URL (transaction pooler 6543, aws-0-ap-northeast-1) and DATABASE_URL_SESSION (session pooler 5432). Migrations 0000 to 0002 are already applied to the live DB. Never print secret values.
- After each phase: `pnpm typecheck`, `pnpm lint`, `pnpm test`; fix failures; commit.
- Git: commit with the existing git identity. Never change git config. Never add Co-Authored-By or any AI attribution to commits. Never push.
- No em dashes or en dashes in `app`, `components`, `lib/llm`, `lib/compliance`, `scripts/data` (test enforces).
- Keep code simple: small files, clear names. Log every judgment call as one line in `DECISIONS.md`.
- Append a short progress line to `PROGRESS.md` after each phase (phase, result of checks, commit hash) so the build can be monitored.
