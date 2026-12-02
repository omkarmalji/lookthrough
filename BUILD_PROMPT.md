# Build prompt: Lookthrough prototype (working name)

> Save this file as `BUILD_PROMPT.md` in an empty repo and tell Claude Code: "Read BUILD_PROMPT.md and build the entire prototype. Work through every phase without stopping to ask me questions."

---

## 0. Your role and how to work

You are a senior full-stack engineer and product designer. Build a **working prototype** of a web app from scratch in this repo, in one session.

Context: this prototype will be demoed privately to a PMS (portfolio management service) manager who is our design partner. It will not be handed over or launched publicly. Prioritise a polished, convincing, working demo over production hardening. Real logic, real data flow, real UI. No billing, no email sending, no team invites.

Working rules:
- Do not stop to ask questions. When something is unclear, choose the most reasonable option, add one line to `DECISIONS.md` (decision + reason), and keep going.
- Plan first: create a task list covering every phase in section 14, then work through it in order.
- After each phase, run `pnpm typecheck`, `pnpm lint` and `pnpm test`. Fix every failure before moving on.
- Commit after each phase with a clear message.
- Never hardcode secrets. Every key goes in `.env.local` and is listed in `.env.example`.
- If an external key is missing, the feature degrades cleanly (skip that source, use a template, show a small "not connected" note). The app must run fully on seeded demo data with only Supabase configured.
- Keep code simple and maintainable for a solo founder: small files, clear names, no abstractions without a reason.
- Never use em dashes or en dashes in any UI copy, prompts or generated text.

---

## 1. What the product is

**One line:** A web portal that collects everything that can affect Indian equities and shows it against each investor's actual holdings, across stocks, mutual funds, PMS, AIFs and unlisted shares.

**The problem:** An Indian HNI's or PMS client's money sits in many places. When something happens (RBI policy, oil spike, US tariffs, a SEBI circular, a company filing, a geopolitical event) nobody quickly says which holdings are touched and how much money that is. PMS managers do this by hand across hundreds of clients.

**The core loop:**
1. Holdings come in (broker CSV, manual entry for PMS/AIF/unlisted, optionally CAS PDF).
2. The app looks through funds and PMS strategies to the underlying companies, then maps companies to sectors and "factors" (oil-sensitive, USD revenue, rate-sensitive, etc.).
3. Events come in from filings, regulators, macro data and global news.
4. Each event is matched to holdings directly (company named) or through factors.
5. The user sees an **impact card**: what happened, which holdings it touches, how much money that is, how similar past events played out. No verdict.
6. An in-app daily briefing page. PMS managers also see "which clients are affected" and can draft a client note to copy or export as PDF.

**Two modes, one product:**
- **Firm** (PMS manager or RIA): many clients. This is the main demo.
- **Investor** (individual, HNI, NRI): one household.

**Positioning lines:**
- Firm: "See which clients an event touches, in seconds."
- Investor: "Know what changed in your money before your RM calls you."

---

## 2. Compliance rules (build into code, even for the prototype)

The app shows facts and exposure. It is not an investment adviser or research analyst.

1. **No advice language in generated text.** No buy, sell, hold, exit, accumulate, reduce, trim, add, switch, rebalance, book profit, target price, stop loss, "you should", "we recommend", "consider", ratings, "top pick", "upside of X%". Factual verbs about what others did ("promoter sold 2% stake") are allowed only inside quoted source titles.
2. **Compliance guard** (`lib/compliance/guard.ts`):
   - Banned advice patterns (word-boundary, case-insensitive) in `lib/compliance/banned-patterns.ts`, with unit tests for true and false positives.
   - Every LLM narrative field passes `guard.check(text)`. On a hit: regenerate once with a stricter prompt. On a second hit: fall back to a template card built from structured data.
   - Log every check to `llm_audit_log` (purpose, model, prompt version, output, blocked terms, passed).
3. **Disclaimer** on every impact card, the Today page footer, the briefing page and every exported note: "Information only, not investment advice. Lookthrough is not a SEBI-registered investment adviser or research analyst."
4. **Client notes:** the AI draft stays neutral. The manager edits it and can add their own views. Export is copy-to-clipboard or PDF only. The note footer shows the firm name and SEBI registration number from settings (if filled) plus the disclaimer.
5. **Never move money or shares.** No order placement, no trading, no unlisted marketplace features.
6. **Privacy:** if CAS upload is built, the PDF password is used once in memory and never stored or logged. Uploaded files are deleted after parsing.

---

## 3. Tech stack

- **Package manager:** pnpm
- **Framework:** latest stable Next.js, App Router, React Server Components, Server Actions, TypeScript `strict: true`
- **Styling:** Tailwind CSS v4 + shadcn/ui (restyled, see section 11)
- **Database:** Supabase Postgres (free tier) with `pg_trgm` and `pgcrypto`
- **ORM:** Drizzle ORM + drizzle-kit migrations
- **Auth:** Supabase Auth, email + password (email confirmation off), plus demo login buttons (section 15). No magic links, no OAuth, no invites.
- **Storage:** Supabase Storage private bucket `uploads` (only needed for CAS upload)
- **Jobs:** no job service. Each job is a plain async function in `lib/jobs/*.ts`, callable three ways:
  1. "Run now" buttons on the admin page (server actions)
  2. `POST /api/jobs/[job]` protected by `JOBS_SECRET` (so Vercel Cron can call it later if needed)
  3. `pnpm jobs:watch` local script using `node-cron` that runs the schedules in section 9 while developing
- **LLM:** Anthropic TypeScript SDK. Models from env: `LLM_MODEL_WRITE=claude-sonnet-5-5` (card text, client notes), `LLM_MODEL_FAST=claude-haiku-5-5` (classification, tagging, extraction). Structured JSON via tool use, validated with Zod.
- **Charts:** Recharts (treemap, bars, sparklines)
- **Tables:** TanStack Table
- **PDF export:** `@react-pdf/renderer`
- **Validation:** Zod at every boundary
- **Dates:** display in Asia/Kolkata via `date-fns` + `date-fns-tz`
- **Numbers:** `Intl.NumberFormat('en-IN')` plus a helper for ₹ lakh / crore short forms (₹12.4 L, ₹3.2 Cr)
- **Tests:** Vitest (unit), Playwright (a few smoke tests)
- **Optional CAS parsing:** a small Python FastAPI service using the open-source `casparser` library under `/api/py/*` (Vercel's Next.js + FastAPI pattern with a rewrite in `next.config`), started locally with uvicorn via `concurrently`. Build this last (phase 13). If Python is not available, skip it and note it in `DECISIONS.md`.
- **Deploy (optional):** Vercel, only to share a private demo link.

---

## 4. Repo structure

```
/app
  /(auth)/login                    one-line pitch + login + demo buttons
  /onboarding
  /(app)/app/                      authed shell
    page.tsx                       Today
    briefing/                      printable daily briefing
    portfolio/
    exposure/
    events/  events/[id]/
    clients/  clients/[id]/        firm only
    notes/   notes/[id]/           firm only
    import/
    settings/
  /admin/                          admin only
    jobs/ tags/ factors/ unlisted/ events/new/ audit/ instruments/
  /api/jobs/[job]/route.ts
  /api/py/[...]                    rewrite target for optional Python service
/api                               optional Python FastAPI (index.py, requirements.txt)
/components
  /ui  /cards  /charts  /tables
/lib
  /db          schema.ts, client.ts, queries/
  /auth        session helpers, role guards
  /jobs        one file per job + registry.ts
  /ingestion   sources/*.ts, normalize.ts, dedupe.ts
  /engine      lookthrough.ts, exposure.ts, matching.ts, analogues.ts, severity.ts
  /llm         client.ts, prompts/*.ts (versioned), schemas.ts
  /compliance  guard.ts, banned-patterns.ts, disclaimer.ts
  /prices      provider.ts, amfi.ts, manual.ts, yahoo.ts, demo.ts
  /nri         clocks.ts, tax.ts
  /format      money.ts, dates.ts
/scripts       seed.ts, tag-universe.ts, jobs-watch.ts
/tests         unit, e2e, fixtures
/drizzle       migrations
DECISIONS.md  README.md  .env.example
```

---

## 5. Data model (Drizzle schema)

Tenant tables carry `org_id`. Add Supabase Row Level Security so a user only sees rows of orgs they belong to (the design partner may load real client data). Jobs use the service role.

**Tenancy**
- `orgs`: id, name, type (`individual` | `pms` | `ria`), sebi_reg_no (nullable), materiality_threshold_pct (default 2.0), created_at
- `memberships`: user_id, org_id, role (`owner` | `analyst`), created_at
- `profiles`: user_id, full_name, is_platform_admin (bool)
- `clients`: id, org_id, name, residency (`resident` | `nri` | `oci`), country_code, notes, created_at. Individual orgs get one client "Me" automatically.

**Instruments and look-through**
- `instruments`: id, type (`equity_listed` | `etf` | `mf` | `pms_strategy` | `aif` | `unlisted_equity` | `bond` | `cash` | `other`), name, isin (unique nullable), nse_symbol, bse_code, amfi_code, sector, industry, created_at
- `instrument_constituents`: parent_instrument_id, child_instrument_id, weight_pct, as_of, source (`amc_disclosure` | `pms_factsheet` | `aif_statement` | `manual`)
- `prices`: instrument_id, date, close, source. Unique (instrument_id, date, source).
- `unlisted_quotes`: instrument_id, source_name, source_url, price, observed_on

**Holdings**
- `portfolios`: id, org_id, client_id, name, source (`cas` | `broker_csv` | `manual` | `pms_statement` | `aif_statement`), as_of
- `holdings`: id, org_id, portfolio_id, instrument_id, quantity, avg_cost, value_inr, as_of, acquired_on (nullable), nri_route (`repatriable` | `non_repatriable` | null), funding_account (`NRE` | `NRO` | `FCNR` | null)

**Factors**
- `factors`: id, slug, name, description, category (`commodity` | `currency` | `rates` | `macro` | `geopolitical` | `regulatory` | `sector_demand`)
- `instrument_factor_exposures`: instrument_id, factor_id, direction (`positive` | `negative` | `mixed`), strength (1 to 3), rationale, confidence (0 to 1), status (`suggested` | `approved` | `rejected`)

**Events and impacts**
- `events`: id, type (`corporate_filing` | `regulatory` | `macro` | `news` | `geopolitical` | `manual`), title, summary, source_name, source_url, published_at, severity (1 to 3), dedupe_hash (unique), cluster_id, raw (jsonb), status (`new` | `classified` | `matched` | `ignored`), created_at
- `event_entities`: event_id, instrument_id, relation (`subject` | `mentioned`)
- `event_factors`: event_id, factor_id, direction (`up` | `down` | `uncertain`), magnitude (1 to 3)
- `impacts`: id, org_id, event_id, client_id, exposure_inr, exposure_pct, matched_via (`direct` | `lookthrough` | `factor`), details (jsonb: touched holdings with paths such as "HDFC Bank via Parag Parikh Flexi Cap"), is_material, seen_at, pinned
- `impact_cards`: id, org_id, event_id, client_id (nullable for org-level), body (jsonb, section 9), model, prompt_version, compliance_passed, fallback_used, created_at
- `client_notes`: id, org_id, client_id, event_id, body_md, status (`draft` | `final`), updated_at

**Macro**
- `macro_series`: id, code, name, unit, source (`fred` | `manual`), move_rule (jsonb, e.g. `{ "window_days": 5, "pct": 5 }`)
- `macro_observations`: series_id, date, value

**NRI**
- `tax_rules`: key, value (jsonb), effective_from, note. Rates and holding periods live here, never hardcoded.

**Ops**
- `job_runs`: id, job, started_at, finished_at, status, counts (jsonb), error
- `llm_audit_log`: id, org_id, purpose, model, prompt_version, input_hash, output (jsonb), blocked_terms (text[]), passed, created_at

---

## 6. Holdings import (`/app/import`)

**A. Broker CSV** (build first)
- Accept Zerodha Console holdings CSV, Groww holdings export, and a generic template (`client_name, symbol_or_isin, quantity, avg_cost, last_price, acquired_on`). Auto-detect by headers. Downloadable template.
- Firm mode: the generic template has a `client_name` column so a whole book of clients imports from one file (this is how the design partner will try real data). Missing clients are created.
- Review screen: matched rows, unmatched rows with search-to-map (ISIN, then symbol, then fuzzy name via pg_trgm), totals. Confirm to write.

**B. Manual entry** (PMS, AIF, unlisted, anything)
- Form: type, name, value or quantity, as-of date, acquired-on date.
- `pms_strategy` and `aif`: optional constituents. Paste or upload top holdings (name or ISIN + weight %). An "Extract with AI" button sends pasted factsheet text to `LLM_MODEL_FAST` and returns `{ name, isin?, weight_pct }[]` for confirmation. Remaining weight becomes an "Unmapped" bucket.
- `unlisted_equity`: name, quantity, acquired-on, optional NRI route and funding account.

**C. CAS PDF** (optional, phase 13)
- Upload + password field. Server action sends to `POST /api/py/cas/parse`, which uses `casparser`. Map to instruments by ISIN, AMFI code, then fuzzy name. Same review screen.
- Unit-test the mapping layer with a synthetic fixture `tests/fixtures/cas-sample.json` you create.

---

## 7. Prices and valuation

`PriceProvider` interface in `lib/prices/provider.ts`: `getCloses(instrumentIds, from, to)`.

- `DemoProvider`: synthetic seeded prices (section 15). Default.
- `AmfiNavProvider`: daily MF NAVs from AMFI's public NAVAll text file.
- `ManualProvider`: `last_price` from CSV and user-entered values.
- `YahooProvider`: NSE end-of-day closes via `yahoo-finance2`, enabled only when `ALLOW_UNLICENSED_PRICES=true`. Show a small "prototype prices" badge in the header when active. README must say to replace it with a licensed source before any public launch.

Valuation: latest close × quantity, else last statement value. Always show the "as of" date. Never show intraday prices. Unlisted holdings show a price band (min to max of quotes in the last 30 days) with source and date, never a single price.

---

## 8. Look-through and exposure engine (`lib/engine`)

**Look-through:** recursively expand each holding through `instrument_constituents` (MF to stocks, fund of funds to funds to stocks, PMS strategy to stocks), max depth 3, latest `as_of` per parent. Output `{ underlyingInstrumentId, valueInr, paths: string[] }[]`. Uncovered weight becomes an "Unmapped" line named after its parent.

**Exposure:** aggregate by underlying company, sector, industry and factor (factor exposure = sum of underlying value tagged with that factor, split by direction; suggested tags count but are marked "unreviewed"). ₹ and % of the client's total. Concentration facts: top 10 underlying names with source breakdown ("HDFC Bank 14.2%: direct 6.1%, Parag Parikh Flexi Cap 4.3%, Northstar PMS 3.8%").

**Matching**, per event: direct (event entities present in a client's look-through) and factor (event factors × client factor exposures). Compute exposure ₹ and %. `is_material` when exposure_pct ≥ org threshold, or a direct filing on a holding with severity ≥ 2. Write `impacts`, then generate cards for material ones.

**Analogues:** past events with overlapping factors and the same direction; for each, median price move of the client's currently held companies tagged with those factors over 5 and 20 trading days afterwards, from `prices`. Up to 3. If too little data: "Not enough history yet". Always label "Past moves do not predict future moves."

**Severity:** rules first (macro move size, regulator source, filing category such as results, rating change, pledge, auditor resignation, block deal), then the LLM classifier may raise it one level with a reason.

Unit-test look-through math, unmapped bucket, factor aggregation and materiality.

---

## 9. Event ingestion and the impact card

**Source interface** (`lib/ingestion/sources/*.ts`):
```ts
interface Source {
  id: string;
  enabled(): boolean;                    // false if a required key is missing
  fetch(since: Date): Promise<RawItem[]>;
  normalize(raw: RawItem): EventInput;   // Zod-validated
}
```

Sources:
1. **NSE corporate announcements** via NSE's published RSS feeds.
2. **BSE corporate announcements** via the public endpoint used by bseindia.com, behind `ENABLE_BSE_SOURCE`. Custom User-Agent, at most every 15 minutes, cached.
3. **SEBI** circulars and press releases via RSS.
4. **RBI** press releases and notifications via RSS.
5. **FRED** (`FRED_API_KEY`, free): `DCOILBRENTEU` (Brent), `DEXINUS` (USD/INR), `DGS10` (US 10Y), `DFF` (Fed funds), `DTWEXBGS` (broad dollar). When a series breaches its `move_rule`, create a macro event like "Brent crude up 8.2% in 5 days".
6. **GDELT DOC 2.0 API** (no key): saved queries for India tariffs, US Fed, OPEC, Middle East conflict, Russia sanctions, China supply chain, monsoon, India budget, US H-1B, USFDA. Store headline, source, URL and snippet only. Never fetch full articles.
7. **Manual events:** a form for admins and firm users (title, summary, source URL, factors, companies). This is key for live demos ("let's see what happens if oil jumps 9%").

**Jobs** (`lib/jobs`, all runnable from the admin page):
- `ingest-filings` (NSE, BSE): every 15 min on weekdays 09:00 to 18:00 IST in `jobs:watch`
- `ingest-regulators` (SEBI, RBI): hourly
- `ingest-macro` (FRED): daily 07:00 IST
- `ingest-news` (GDELT): every 30 min
- `classify-events`: `LLM_MODEL_FAST` returns `{ severity, factors: [{ slug, direction, magnitude }], entities: [{ name, isin?, nse_symbol? }], is_india_relevant, reason }`. Resolve entities to instruments. Drop events with `is_india_relevant=false`. Without an LLM key, fall back to keyword rules per factor.
- `match-events`: run matching for every org, write impacts, generate cards
- `prices-amfi`: daily
- `suggest-tags`: tag companies that appear in holdings but have no factor tags
- `run-all`: runs the chain in order (big button on admin page, good for demos)

Dedupe with `dedupe_hash` = sha256(normalised title + source + date). Cluster near-duplicate news within 24h by pg_trgm similarity > 0.6 into one `cluster_id`.

**Impact card body** (Zod `ImpactCardBody`):
```ts
{
  headline: string,              // neutral, max 90 chars
  what_happened: string,         // 2 to 3 sentences, facts from the source only
  why_it_touches_you: string,    // 1 to 2 sentences, neutral
  touched_holdings: { name, via: string[], exposure_inr, exposure_pct, matched_via }[],
  total_exposure_inr, total_exposure_pct,
  factors: { slug, name, direction }[],
  analogues: { event_title, date, median_move_5d_pct, median_move_20d_pct, n_companies }[],
  sources: { name, url, published_at }[],
  disclaimer: string
}
```
- All numbers come from the engine. The LLM writes only `headline`, `what_happened` and `why_it_touches_you`, given source text and computed data.
- Prompts in `lib/llm/prompts/*.ts` with `PROMPT_VERSION`. Card system prompt: plain, calm English for a busy Indian investor; facts only; cite only provided sources; no predictions; no advice words; no em dashes.
- Run the compliance guard on all three fields. Template fallback when there is no LLM key.

---

## 10. Pages

**Login `/login`:** product name, one-line pitch, email + password, and (when `DEMO_MODE=true`) "Enter as demo PMS firm" and "Enter as demo investor" buttons. No marketing site.

**Onboarding `/onboarding`:** choose Firm or Investor. Firm asks for firm name, type (PMS / RIA), optional SEBI reg no. Then go to import, or "Start with demo data" which copies the demo portfolios into their org.

**Today `/app`** (the most important screen)
- Header: date in IST and a summary line. Firm: "5 events touched 42 of your 25 clients' portfolios today" style, using real counts. Investor: "3 events touched about 11.4% of your portfolio since yesterday."
- Cards sorted by exposure %, then severity. Firm sees org-level event cards with affected-client count and "See clients". Investor sees personal cards.
- **Quiet state:** "Nothing important changed for your holdings today" plus a small "Also happened" list. Design it carefully; it builds trust.
- Card actions: mark seen, pin, open, copy summary, "Draft client note" (firm).

**Briefing `/app/briefing`:** a clean, print-friendly one-page daily briefing (summary line, top cards compact, also-happened list, disclaimer) with a "Download PDF" button. This replaces email digests for the prototype.

**Event detail `/app/events/[id]`:** full card, every touched holding with look-through path, factor chips, analogues table, sources. Firm: affected clients table sorted by exposure %, with "Draft notes for selected".

**Events feed `/app/events`:** filters for type, factor, severity, date range, and "touches my holdings only" (on by default). Search with pg_trgm.

**Portfolio `/app/portfolio`:** client switcher (firm). Holdings grouped by asset type with value, weight, as-of date, source badge. Unlisted shows a price band. NRI columns for NRI clients. Allocation as a horizontal bar.

**Exposure `/app/exposure`:** treemap (sector then company) by look-through value; factor bars (positive / negative, ₹ and %, "unreviewed" marker); concentration table with source breakdown; unmapped bucket with "Add constituents".

**Clients `/app/clients`** (firm): table of client, residency, total value, top 3 factor exposures, events this week. Heatmap tab: events (last 14 days) × clients, coloured by exposure %; click a cell to open that card.

**Client detail `/app/clients/[id]`:** portfolio, exposure and cards in tabs.

**Notes `/app/notes`** (firm): AI draft from a card via `LLM_MODEL_WRITE` (greeting with first name, what happened, how it touches their portfolio with their numbers, neutral close). Textarea editor with preview. Mark final, copy, download PDF. List of drafts and finals.

**Settings `/app/settings`:** profile, org name, SEBI reg no, materiality threshold, per-client NRI profile, read-only list of which data sources are connected.

**Admin `/admin`** (`is_platform_admin`): job runs with "Run now" per job and "Run all"; tag review queue (approve / reject / edit, bulk approve); factor editor; unlisted quotes entry; manual event form; LLM audit log (filter blocked or fallback); instrument manager with MF constituent upload (Excel/CSV with a column-mapping screen).

---

## 11. Design direction

Design is the edge. It should feel calm, trustworthy and premium, like a private banker's morning note. Not a trading terminal, not a generic SaaS template.

- **Mood:** editorial, quiet, generous whitespace, dense only where data needs it. No gradients, no glassmorphism, no purple, no emoji.
- **Colour tokens** (CSS variables, light and dark):
  - Background `#FAF9F6` (dark `#111210`), surface `#FFFFFF` (dark `#1A1B19`)
  - Ink `#1C1C1A`, muted ink `#6B6A65`, border `#E7E5DF`
  - One accent: deep green `#1F5E4A`
  - Semantic, sparingly: negative `#B4432F`, caution `#B7791F`, positive `#2F7A4F`
  - Heatmap: 5-step neutral to accent green. Never red/green for exposure (exposure is not good or bad).
- **Type:** Geist Sans for UI, Newsreader (serif) for card headlines and the Today summary line, Geist Mono with tabular numbers for figures.
- **Components:** shadcn restyled (radius 10px, 1px borders, almost no shadows). Cards have a thin left rule coloured by event type. Small muted text source chips.
- **Numbers:** right-aligned, tabular, Indian grouping, ₹ L / Cr short forms with full value on hover.
- **Motion:** 150ms fades only, respect `prefers-reduced-motion`.
- **States:** designed empty states and skeletons that match the final layout.
- **Accessibility:** AA contrast, keyboard navigation, visible focus, chart aria labels with table fallback.
- **Responsive:** fully usable in a mobile browser.

---

## 12. NRI layer (light, phase 12)

For clients with residency `nri` or `oci`:
- Per holding: route tag (repatriable / non-repatriable) and funding account (NRE / NRO / FCNR), editable.
- Holding clocks: days held and the date each holding becomes long-term, from `tax_rules` (seed: listed equity 12 months, unlisted 24 months). Shown as a fact: "Long-term from 14 Mar 2027".
- Unlisted sale estimator: sale price and quantity in, indicative gain type and tax out, plus a note that the buyer must deduct TDS. Label: "Estimate only. Confirm with your CA."
- Surface `usd_inr` and `nri_rules` factor events for NRI clients.

---

## 13. Out of scope for the prototype

Email sending and digests, payments, landing/marketing site, waitlist, team invites, OAuth, rate limiting, error monitoring, licensed live price feeds, order placement, mobile apps.

---

## 14. Build phases (in order)

1. **Scaffold:** Next.js, Tailwind v4, themed shadcn, fonts, lint/format, Vitest, Playwright, `.env.example`, README skeleton, `DECISIONS.md`.
2. **Database:** Drizzle schema, migrations, RLS, Supabase clients (server, browser, service role for jobs).
3. **Auth:** email + password, demo login buttons, middleware for `/app` and `/admin`, onboarding, org creation.
4. **Seed data** (section 15). The app must look alive after this phase.
5. **UI kit:** money/date helpers with tests, app shell (sidebar desktop, bottom bar mobile), ImpactCard, SourceChip, ExposureBar, empty states, skeletons.
6. **Engine:** look-through, exposure, matching, severity, analogues, with tests.
7. **Compliance and cards:** guard, prompts, card generation, template fallback, audit log.
8. **Today, event detail, events feed, briefing page.**
9. **Portfolio, exposure, clients, heatmap, client detail.**
10. **Notes:** draft, edit, copy, PDF.
11. **Import:** broker CSV (including multi-client), manual entry, AI constituent extraction. **Ingestion:** all sources, dedupe, classify, jobs, admin page, `jobs:watch`. Prices: AMFI and Yahoo providers.
12. **Factors admin and tag review. NRI layer.**
13. **Optional CAS PDF** via Python service.
14. **Polish:** walk every page in light and dark mode at desktop and mobile widths, fix spacing and states, run Playwright smoke tests and axe accessibility checks.
15. **Docs:** README with setup from zero, env vars, how to run jobs, a 5-minute demo script (section 16), and what is stubbed.

---

## 15. Seed data (`pnpm db:seed`)

- Bundled CSV of the Nifty 100 (ISIN, symbol, name, sector, industry) in `scripts/data/`.
- 32 factors (section 17) and suggested factor tags for at least 40 major Nifty companies with short rationales, written by hand into a bundled JSON. If `ANTHROPIC_API_KEY` exists, `pnpm tag:universe` can tag the rest.
- 6 real popular mutual funds (flexi cap, large cap index, mid cap, banking, IT, balanced advantage) with plausible top-20 constituents marked `source=manual`.
- 2 PMS strategies and 1 AIF with **fictional** names ("Northstar Quality PMS", "Banyan Emerging Leaders PMS", "Kestrel Growth AIF Cat II") and constituents.
- 2 unlisted companies with quotes from sources labelled "Sample".
- Demo firm "Demo Capital PMS" (SEBI reg no `INP000000000 (demo)`), 25 clients, mix of resident and NRI (UAE, US, UK, Singapore), portfolios from ₹50 L to ₹12 Cr mixing direct stocks, MFs, PMS, AIF and unlisted.
- Demo individual org "Demo Investor".
- 180 days of synthetic daily prices (random walk with sector correlation, `source=demo`) so charts and analogues work.
- 15 events over the last 30 days: Brent spike, RBI policy hold, US tariffs on pharma, USFDA warning letter, SEBI F&O circular, bank quarterly results, promoter pledge increase, USD/INR move, monsoon forecast, Middle East headline, IT services deal win, a metals price drop, a GST change, a defence order, and one quiet day. Run them through the real engine to create impacts and cards (template fallback if no LLM key).
- Demo users: `firm@demo.local` and `investor@demo.local` (password in `.env.example`), plus `admin@demo.local` with `is_platform_admin`. Demo buttons sign in as these when `DEMO_MODE=true`.

---

## 16. Demo script (put in README)

1. Enter as demo PMS firm. Today shows the summary line and impact cards.
2. Open the oil event: touched holdings with look-through paths, exposure, analogues.
3. Open affected clients, pick 3, draft notes, edit one, download PDF.
4. Clients heatmap: which clients carry the most exposure across the last 2 weeks.
5. Exposure page for one client: treemap, factor bars, concentration across direct, MF and PMS.
6. Admin: create a manual event "Brent crude up 9% on Middle East escalation", click "Run all", return to Today and show new cards.
7. Import a multi-client CSV and show the review screen.

---

## 17. Factor taxonomy seed

`crude_oil`, `natural_gas`, `usd_inr`, `us_rates`, `india_policy_rate`, `india_inflation`, `india_bond_yields`, `us_tariffs`, `china_supply_chain`, `middle_east_conflict`, `russia_sanctions`, `monsoon_rural_demand`, `govt_capex`, `defence_spending`, `us_it_demand`, `usfda_regulation`, `steel_metals_prices`, `copper_aluminium`, `gold_price`, `bank_credit_growth`, `rbi_banking_regulation`, `auto_demand`, `ev_transition`, `real_estate_cycle`, `power_demand`, `telecom_tariffs`, `fmcg_input_costs`, `gst_changes`, `fii_flows`, `sebi_market_rules`, `pli_export_incentives`, `nri_rules`. Each gets a one-line plain description.

---

## 18. Environment variables (`.env.example`)

```
# App
NEXT_PUBLIC_APP_NAME=Lookthrough
NEXT_PUBLIC_APP_URL=http://localhost:3000
DEMO_MODE=true
DEMO_PASSWORD=demo-lookthrough
JOBS_SECRET=change-me

# Supabase (required)
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
DATABASE_URL=

# LLM (recommended)
ANTHROPIC_API_KEY=
LLM_MODEL_WRITE=claude-sonnet-5-5
LLM_MODEL_FAST=claude-haiku-5-5

# Data sources (optional)
FRED_API_KEY=
ENABLE_BSE_SOURCE=true
ALLOW_UNLICENSED_PRICES=false

# Optional CAS service
PY_SERVICE_URL=http://127.0.0.1:8000
```

---

## 19. Acceptance criteria (do not finish until all pass)

- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` pass with zero errors.
- [ ] With only Supabase keys and `pnpm db:seed`, the demo firm sees a populated Today page, briefing, events feed, clients table, heatmap, exposure treemap and at least 5 impact cards.
- [ ] The demo investor sees cards with look-through paths like "HDFC Bank via [fund name]".
- [ ] A multi-client CSV import creates clients and holdings and updates exposure.
- [ ] Manual PMS entry with pasted constituents updates exposure.
- [ ] A manual event plus "Run all" creates new impacts and cards for affected demo clients.
- [ ] The guard blocks a test output containing "investors should consider selling" and the card falls back to a template; the audit log records it.
- [ ] Notes can be drafted, edited, copied and exported as PDF with the firm footer and disclaimer.
- [ ] RLS test: a user in org A cannot read org B's holdings, impacts or notes.
- [ ] Every page works with no LLM key and no FRED key (templates and keyword rules).
- [ ] No em dashes or en dashes in UI strings, prompts or templates (a test greps `app`, `components`, `lib/llm`).
- [ ] Today and briefing pages have no serious axe violations.
- [ ] README covers setup from zero in under 12 steps, the demo script, and what is stubbed.
