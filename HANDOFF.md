# Lookthrough handoff

Lookthrough has a working private web prototype and a seeded Supabase demo. Use [README.md](README.md) for setup, jobs and the five-minute demo. [PROGRESS.md](PROGRESS.md) records phase checks and commits. [BUILD_PROMPT.md](BUILD_PROMPT.md) remains the original specification, and [DECISIONS.md](DECISIONS.md) records implementation decisions.

The demo runs with Supabase and no Anthropic or FRED key. Try both demo buttons at `/login`. The demo admin uses the separate `DEMO_ADMIN_PASSWORD` in `.env.local`.

Workspace reads use `withUser()` and Supabase RLS. Seed and jobs use a raw database connection. Keep migrations additive and run `pnpm db:generate` for schema changes. Keep secrets local. After each phase, check types, lint and tests. Commit with the existing git identity. Leave Git configuration unchanged, omit AI attribution, and do not push.

Live feeds can fail independently. Admin Jobs reports each result. CAS is optional and runs through the local Python service. Use the original PDF from its issuer to exercise its full parsing flow.
