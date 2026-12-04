# Decisions

One line per decision: what was chosen, and why.

- Next.js 16.5 with `cacheComponents: false`: every page is per-user and dynamic, so the classic dynamic model avoids wrapping every cookie read in Suspense.
- Route protection lives in `proxy.ts` (Next 16 renamed `middleware` to `proxy`).
- shadcn/ui with the Radix base and Nova preset, then restyled with the tokens from the build prompt.
- Tailwind v4 runs through the `@tailwindcss/turbopack` loader that create-next-app 16.5 sets up, not PostCSS.
- Database connections use the Supabase pooler (transaction pooler on 6543 for the app with `prepare: false`, session pooler on 5432 for migrations and seed) because the direct host is IPv6 only on the free tier.
- Added `DATABASE_URL_SESSION` env var for migrations and seed; it falls back to `DATABASE_URL`.
- Private instruments (an org's own PMS, AIF or unlisted entries) and firm-created manual events carry an owner org id so RLS keeps them inside that org; shared reference data stays readable by every signed-in user.
- User-scoped reads go through `withUser()` (sets role `authenticated` and JWT claims in a transaction) so RLS applies to Drizzle queries; jobs and seed use the raw connection.
- RLS is tested offline against PGlite with a stub `auth.uid()`, using the real migration files.
- The guard exempts only exact supplied source titles inside quotes. It checks and audits both generated attempts and the text ultimately served by the fallback.
- The proxy refreshes the session and the server checks database membership and admin status. Authenticated users can edit only their display name in profiles.
- Onboarding creates membership, profile and optional demo portfolio copies in one transaction, with a per-user lock to prevent duplicate workspaces.
- Demo holdings, prices and events use deterministic IDs and clearly marked synthetic sources. The admin demo credential is separate from both public demo credentials.
- Matching uses the same engine for seeded and real workspaces. The event materiality threshold controls card creation and card refresh preserves pins and seen status.
- Portfolio and client tables use semantic HTML with their filtering on the server. Recharts handles the exposure treemap, with the underlying numbers available in tables.
- Repeated drafting for the same client and event opens the existing note. Copy includes the current preview; PDF reflects the saved version.
- CSV confirmation atomically replaces the same broker snapshot for each listed client. Manual positions keep their own statement value so broker prices never become global prices.
- Job runs are recorded in Postgres with concurrency checks. Source failures are reported as partial runs and the remaining jobs continue.
- NRI holding periods and long-term rates come from dated tax rules. Short-term estimates use an optional rate supplied by the user because it depends on their circumstances.
- Admin disclosure uploads accept CSV and Excel, preview the mapped columns and replace only the selected fund and disclosure date on confirmation.
- CAS PDFs go from an authenticated server action directly to a loopback Python service. The service returns holdings only and never persists a PDF or password.
- Calculated exposure, card bodies and workspace type are server-managed. Session roles may update card pins, seen status and saved note text.
- Only seeded demo portfolios use synthetic closes. Imported positions retain their stated value if no real close is available.
- LLM: added an OpenAI-compatible path (Groq free tier by default) beside Anthropic, because the demo needs a no-cost model. On a long 429 the model is paused and cards fall back to templates, and the firm card plus the most exposed clients are generated first.
- Demo book: 25 clients now follow seven mandates (financials, technology, healthcare, energy, conservative funds, consumer, mid cap) instead of one shared core, so events split the book the way a real PMS book does.
- Demo firm materiality threshold is 5% (the product default stays 2%), because factor matches through diversified funds touch most clients at small sizes.
- A filing makes an impact material without crossing the threshold only when the client holds the named company directly. A company reached only through a fund must cross the threshold.
- Firm cards count clients above the threshold (not every client touched), list the three most exposed, and split rupee exposure by each holding's tagged sensitivity (negative, positive, mixed). Sensitivity is a stated tag, not a forecast.
- Hand-written factor tags seed as approved; model-suggested tags stay in the review queue.
- Routine regulator items (daily auctions, money market operations, T-bills, periodic reports, draft directions) score severity 1, and severity 1 events never raise cards, so a live RBI feed does not flood Today.
- Charts use ECharts (treemap and Sankey) instead of the Recharts treemap: sector headers, zoom and a look-through flow are built in, and colours come from the theme tokens.
- Vercel functions run in hnd1 (Tokyo) because the Supabase database is in ap-northeast-1; the default US region adds a round trip to every query.
- Real client data arrives in the PMS back office holdings template, so the import accepts its exact headers instead of asking for a new format. Statement names are matched exactly (ISIN, symbol, name), then by a same type trigram suggestion the user must see; cash, bonds, unlisted, structured, PMS and AIF rows become workspace private instruments because the shared master lists only listed companies and funds.
- The instrument master holds every NSE listed equity, NSE ETF and AMFI scheme (about 17,000 rows, synced weekly by `sync-instruments`) so real statements match by ISIN instead of becoming private instruments. Pages and jobs therefore load only held instruments and their look-through children, and NAVs are fetched only for held or disclosed funds.
