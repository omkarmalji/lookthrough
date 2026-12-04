# Lookthrough

Lookthrough is a private prototype for Indian PMS firms, RIAs and investors. It connects market events to direct positions and the companies held through funds, PMS strategies and AIFs. Impact cards show facts, exposure and historical context. Client notes can be reviewed, copied or downloaded.

## Set up locally

1. Install Node.js 22+, pnpm 10 and Git. Python 3.12+ is optional for CAS PDFs.
2. Install dependencies with `pnpm install --frozen-lockfile`.
3. Create a Supabase project with email and password authentication. Copy `.env.example` to `.env.local`.
4. Fill in the Supabase project URL, anon key, service role key, transaction pooler URL and session pooler URL. Supabase **Connect** shows both database URLs. Keep the service role and database credentials in `.env.local`.
5. Run `pnpm db:migrate` to install the schema, extensions and workspace access policies.
6. Keep `DEMO_MODE=true` and run `pnpm db:seed`. This creates sample workspaces and demo sign-ins, then generates cards through the matching engine. Seed writes a separate `DEMO_ADMIN_PASSWORD` to `.env.local` if the field is empty.
7. Run `pnpm dev` and open [http://localhost:3000/login](http://localhost:3000/login). Use a demo button. For Admin, sign in with `admin@demo.local` and the dedicated password from `.env.local`.
8. To start an empty workspace, create an email/password user in the Supabase Authentication dashboard with email confirmed. Sign in as that user to open onboarding.

The shared demo accounts contain sample data. Use separate workspace credentials for actual clients. Rerun seed to bring sample event dates forward. Check existing demo Auth credentials if you change their passwords after seeding.

## Configuration

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Authentication and demo account provisioning |
| `DATABASE_URL`, `DATABASE_URL_SESSION` | Application transaction pooler and migration session pooler |
| `DEMO_MODE`, `DEMO_PASSWORD`, `DEMO_ADMIN_PASSWORD` | Demo buttons and demo account credentials |
| `PUBLIC_DEMO_ENTRY` | With demo mode enabled, lets visitors open the shared sample workspace without signing in |
| `JOBS_SECRET` | Optional bearer token for the jobs API. Use a random token to enable API calls |
| `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL_WRITE`, `LLM_MODEL_FAST` | Optional narration, classifying, tag suggestions and factsheet extraction. Defaults target the Groq free tier (`openai/gpt-oss-120b` and `openai/gpt-oss-20b`). Set `LLM_PROVIDER=anthropic` with `ANTHROPIC_API_KEY` to use Claude instead |
| `FRED_API_KEY` | Optional macro data source |
| `ENABLE_BSE_SOURCE`, `ALLOW_UNLICENSED_PRICES` | Optional BSE announcements and Yahoo Finance prototype closes |
| `PY_SERVICE_URL` | Local CAS service, default `http://127.0.0.1:8000` |

Without an LLM key, cards and notes use neutral templates, classification uses keyword rules, and constituents can be entered manually. Without FRED, the job is skipped. Other sources and the demo keep running. On the Groq free tier (about 8,000 tokens per minute per model) a large Run all writes the firm card and the most exposed clients with the model first; once the rate limit is hit, the rest use templates until the window resets.

## Five-minute demo

1. Enter as the demo PMS firm (or open `/demo` on the hosted link). Today shows how many clients each event puts above the materiality threshold, the three most exposed clients, and exposure split by tagged sensitivity. Open the Brent card to see look-through paths, factors and historical analogues.
2. In **Affected clients**, note which clients are above the threshold and which are touched below it. Select three names and draft notes. Open one, make an edit, mark it final, copy it and download the PDF.
3. Open **Clients → Heatmap**. Clients are sorted by total exposure, so the mandate clusters (banks, technology, healthcare, energy) stand out. Select a cell to open that client card.
4. Open **Exposure** for one client: the sector treemap (select a sector to zoom), the look-through flow from funds and PMS to companies, factor bars and the concentration table.
5. Open **Events → Create scenario**. Type "Brent crude up 9% on Middle East escalation" and a line of detail, select **Fill factors with AI**, review the picks and save. New cards appear at once; AI summaries replace the template text within a minute.
6. Open **Import holdings**, download the holdings template (the same columns as the PMS back office template), fill two rows such as `HDFC Bank Ltd` as a Stock and a Cash balance, then review the matches, suggestions and private instruments, and confirm.

## Jobs and imports

- `pnpm jobs:run sync-instruments` loads every NSE listed equity, NSE ETF and AMFI scheme into the shared instrument list (Vercel Cron repeats it weekly). Run it once on a new database before importing real statements.
- `pnpm jobs:run run-all` runs the same chain as Admin. Run one job with `pnpm jobs:run match-events`.
- Matching writes template cards first and then rewrites the most visible ones with the model (firm cards, newest events, largest exposures). `pnpm cards:narrate [limit]` rewrites more template cards in batches and waits out free tier rate limits.
- On production, `.github/workflows/jobs.yml` POSTs to `/api/jobs/<job>?background=1` with the `JOBS_SECRET` repository secret: `news-cycle` (filings, regulators, news, classify, match) every 30 minutes from 07:00 to 23:30 IST, company news every 4 hours and NAVs, macro and tag suggestions nightly. Vercel Cron runs the weekly instrument and index syncs.
- `pnpm jobs:watch` runs the schedules in Asia/Kolkata. Jobs record partial source failures and keep the chain moving.
- POST to `/api/jobs/<job>` with `Authorization: Bearer <JOBS_SECRET>` if you configure an external scheduler. The example secret leaves this endpoint disabled.
- CSV confirmation replaces the prior snapshot for the same client and broker. Generic files can contain multiple clients. Enter a dedicated client when a broker file omits names.
- The holdings template (Account, Investment, Investment type, Current value (INR), Amount invested (INR), Units, Owner, Sector, Notes, Statement date, plus optional ISIN or symbol, Client, Currency, Current value (currency) and FX rate (INR)) imports files filled for the PMS back office unchanged. **Copy AI instructions** on the import page gives an AI the rules for filling it from statements. Each account becomes its own snapshot, and confirming replaces only the accounts in the file. Amount invested is a total, so per unit cost is stored only when Units is given. Rupees stay the primary value: a foreign holding gives its currency value and the rupee rate, and the import calculates or checks Current value (INR). Owner, Notes and the currency columns are not stored.
- For CAS, create a virtual environment with `python -m venv .venv` and install `api/requirements.txt` with its Python. Run `pnpm dev:all` or run `pnpm dev:cas` beside the web app. CAS takes original issuer PDFs up to 5 MB and returns holdings for review without saving the PDF or password. [CASParser formats](https://github.com/codereverser/casparser#supported-inputs)

## Sample data and limits

- The Nifty 100 instrument list comes from NSE. Demo positions, fund allocations, valuation history, events and unlisted quotes are illustrative. The synthetic demo price history should not be used for actual portfolios. [NSE Nifty 100](https://betanseapi.nseindia.com/static/products-services/indices-nifty100-index)
- Live ingestion covers NSE and SEBI RSS, RBI releases and notifications, optional BSE and FRED, GDELT headlines and AMFI NAVs. GDELT keeps headline metadata and any returned snippet. Source availability is shown in job history. [NSE feeds](https://www.nseindia.in/static/rss-feed), [SEBI feed](https://www.sebi.gov.in/rss.html), [RBI feeds](https://rbi.org.in/Scripts/rss.aspx), [FRED API](https://fred.stlouisfed.org/docs/api/fred/series_observations.html), [GDELT DOC API](https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/), [AMFI NAVs](https://www.amfiindia.com/net-asset-value)
- Yahoo closes are opt-in for the prototype and must be replaced with a licensed source before a public launch. EOD valuation uses available closes or statement values. Unlisted shares show a range with source and date.
- NRI estimates are indicative base tax calculations. Rule records carry effective dates. Short-term rates depend on the taxpayer. [Income Tax Department](https://www.incometaxindia.gov.in/en/sale-of-shares)
- The hosted prototype opens the shared demo to visitors. Admin and private workspaces require an authorized app account. Email delivery, orders, and payments are out of scope.

## Checks

Run `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build`. Unit tests use PGlite for RLS and do not need Docker. For browser checks, install Chromium with `pnpm exec playwright install chromium`, then run `pnpm test:e2e` against the seeded build. Set `E2E_BROWSER_CHANNEL=chrome` to use installed Chrome. Set `E2E_WRITES=true` for the sample import and notes flow, and `E2E_FULL_WALK=true` for full desktop and mobile page checks.
