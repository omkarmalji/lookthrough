import { sql, type SQLWrapper } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgPolicy,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { DealerQuoteSource } from "@/lib/private-markets/quotes";

const num = (name: string) => numeric(name, { mode: "number" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// Enums
export const orgType = pgEnum("org_type", ["individual", "pms", "ria"]);
export const memberRole = pgEnum("member_role", ["owner", "analyst"]);
export const residency = pgEnum("residency", ["resident", "nri", "oci"]);
export const instrumentType = pgEnum("instrument_type", [
  "equity_listed",
  "etf",
  "mf",
  "pms_strategy",
  "aif",
  "unlisted_equity",
  "bond",
  "cash",
  "other",
]);
export const constituentSource = pgEnum("constituent_source", [
  "amc_disclosure",
  "pms_factsheet",
  "aif_statement",
  "manual",
  // Look-through derived from an index or category benchmark, used only until a real disclosure exists.
  "estimate",
]);
export const portfolioSource = pgEnum("portfolio_source", [
  "cas",
  "broker_csv",
  "manual",
  "pms_statement",
  "aif_statement",
]);
export const nriRoute = pgEnum("nri_route", ["repatriable", "non_repatriable"]);
export const fundingAccount = pgEnum("funding_account", ["NRE", "NRO", "FCNR"]);
export const factorCategory = pgEnum("factor_category", [
  "commodity",
  "currency",
  "rates",
  "macro",
  "geopolitical",
  "regulatory",
  "sector_demand",
]);
export const exposureDirection = pgEnum("exposure_direction", ["positive", "negative", "mixed"]);
export const tagStatus = pgEnum("tag_status", ["suggested", "approved", "rejected"]);
export const eventType = pgEnum("event_type", [
  "corporate_filing",
  "regulatory",
  "macro",
  "news",
  "geopolitical",
  "manual",
]);
export const eventStatus = pgEnum("event_status", ["new", "classified", "matched", "ignored"]);
export const entityRelation = pgEnum("entity_relation", ["subject", "mentioned"]);
export const moveDirection = pgEnum("move_direction", ["up", "down", "uncertain"]);
export const matchedVia = pgEnum("matched_via", ["direct", "lookthrough", "factor"]);
export const noteStatus = pgEnum("note_status", ["draft", "final"]);
export const macroSource = pgEnum("macro_source", ["fred", "manual"]);

// Tenancy
export const orgs = pgTable("orgs", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  type: orgType("type").notNull(),
  sebiRegNo: text("sebi_reg_no"),
  materialityThresholdPct: num("materiality_threshold_pct").notNull().default(2),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: createdAt(),
});

export const memberships = pgTable(
  "memberships",
  {
    userId: uuid("user_id").notNull(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull().default("owner"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.orgId] })],
);

export const profiles = pgTable("profiles", {
  userId: uuid("user_id").primaryKey(),
  fullName: text("full_name"),
  isPlatformAdmin: boolean("is_platform_admin").notNull().default(false),
});

export const clients = pgTable(
  "clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    residency: residency("residency").notNull().default("resident"),
    countryCode: text("country_code").notNull().default("IN"),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("clients_org_idx").on(t.orgId)],
);

// Instruments and look-through
export const instruments = pgTable(
  "instruments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: instrumentType("type").notNull(),
    name: text("name").notNull(),
    isin: text("isin").unique(),
    nseSymbol: text("nse_symbol"),
    bseCode: text("bse_code"),
    amfiCode: text("amfi_code"),
    quoteSymbol: text("quote_symbol"),
    quoteCurrency: text("quote_currency"),
    sector: text("sector"),
    industry: text("industry"),
    // Set for private instruments an org created (its own PMS, AIF or unlisted entry).
    ownerOrgId: uuid("owner_org_id").references(() => orgs.id, { onDelete: "cascade" }),
    // Index and asset class nodes used only inside look-through; never offered when mapping holdings.
    synthetic: boolean("synthetic").notNull().default(false),
    // Index a fund or ETF tracks, as its exchange or AMC states it (for example "Nifty Private Bank").
    benchmark: text("benchmark"),
    createdAt: createdAt(),
  },
  (t) => [
    index("instruments_symbol_idx").on(t.nseSymbol),
    index("instruments_owner_idx").on(t.ownerOrgId),
    check("instruments_private_quote_check", sql`
      (${t.quoteSymbol} is null and ${t.quoteCurrency} is null) or
      (${t.ownerOrgId} is not null and ${t.quoteSymbol} is not null and
        ${t.quoteSymbol} ~ '^[A-Za-z0-9.=^-]{1,20}$' and
        ${t.quoteCurrency} is not null and ${t.quoteCurrency} in ('INR', 'USD', 'EUR'))
    `),
  ],
);

export const instrumentConstituents = pgTable(
  "instrument_constituents",
  {
    parentInstrumentId: uuid("parent_instrument_id")
      .notNull()
      .references(() => instruments.id, { onDelete: "cascade" }),
    childInstrumentId: uuid("child_instrument_id")
      .notNull()
      .references(() => instruments.id, { onDelete: "cascade" }),
    weightPct: num("weight_pct").notNull(),
    asOf: date("as_of").notNull(),
    source: constituentSource("source").notNull().default("manual"),
  },
  (t) => [
    primaryKey({ columns: [t.parentInstrumentId, t.childInstrumentId, t.asOf] }),
    index("constituents_child_idx").on(t.childInstrumentId),
  ],
);

export const prices = pgTable(
  "prices",
  {
    instrumentId: uuid("instrument_id")
      .notNull()
      .references(() => instruments.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    close: num("close").notNull(),
    source: text("source").notNull(),
  },
  (t) => [
    unique("prices_unique").on(t.instrumentId, t.date, t.source),
    index("prices_date_idx").on(t.date),
  ],
);

export const unlistedQuotes = pgTable("unlisted_quotes", {
  id: uuid("id").primaryKey().defaultRandom(),
  instrumentId: uuid("instrument_id")
    .notNull()
    .references(() => instruments.id, { onDelete: "cascade" }),
  sourceName: text("source_name").notNull(),
  sourceUrl: text("source_url"),
  price: num("price").notNull(),
  observedOn: date("observed_on").notNull(),
});

function privateInstrumentPolicies(table: string, instrumentId: SQLWrapper) {
  const ownerOrg = sql`(select i.owner_org_id from public.instruments i where i.id = ${instrumentId})`;
  const member = sql`public.is_org_member(${ownerOrg})`;
  const owner = sql`public.is_org_owner((select i.owner_org_id from public.instruments i join public.orgs o on o.id = i.owner_org_id where i.id = ${instrumentId} and not o.is_demo))`;
  return [
    pgPolicy(`${table}_read`, { for: "select", to: "authenticated", using: member }),
    pgPolicy(`${table}_owner_write`, { for: "all", to: "authenticated", using: owner, withCheck: owner }),
  ];
}

export const privateCompanyProfiles = pgTable(
  "private_company_profiles",
  {
    instrumentId: uuid("instrument_id").primaryKey().references(() => instruments.id, { onDelete: "cascade" }),
    legalName: text("legal_name"),
    cin: text("cin"),
    isin: text("isin"),
    sector: text("sector"),
    website: text("website"),
    ipoStatus: text("ipo_status", { enum: ["private", "drhp_filed", "listed"] }).notNull().default("private"),
    drhpFiledOn: date("drhp_filed_on"),
    listedSymbol: text("listed_symbol"),
    ratingAgency: text("rating_agency"),
    rating: text("rating"),
    ratingDate: date("rating_date"),
    ratingUrl: text("rating_url"),
    revenueCr: num("revenue_cr"),
    patCr: num("pat_cr"),
    financialsPeriod: text("financials_period"),
    financialsSourceUrl: text("financials_source_url"),
    peers: text("peers").array().notNull().default([]),
    quoteSources: jsonb("quote_sources").$type<DealerQuoteSource[]>().notNull().default([]),
    trackPublic: boolean("track_public").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("private_company_profiles_ipo_status_check", sql`${t.ipoStatus} in ('private', 'drhp_filed', 'listed')`),
    ...privateInstrumentPolicies("private_company_profiles", t.instrumentId),
  ],
).enableRLS();

export const dealerQuotes = pgTable(
  "dealer_quotes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    instrumentId: uuid("instrument_id").notNull().references(() => instruments.id, { onDelete: "cascade" }),
    site: text("site").notNull(),
    url: text("url").notNull(),
    price: num("price").notNull(),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
    observedOn: date("observed_on").notNull().generatedAlwaysAs(sql`(observed_at at time zone 'Asia/Kolkata')::date`),
    flagged: boolean("flagged").notNull().default(false),
  },
  (t) => [
    uniqueIndex("dealer_quotes_instrument_site_day_idx").on(t.instrumentId, t.site, t.observedOn),
    ...privateInstrumentPolicies("dealer_quotes", t.instrumentId),
  ],
).enableRLS();

// Holdings
export const portfolios = pgTable(
  "portfolios",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    source: portfolioSource("source").notNull(),
    asOf: date("as_of").notNull(),
  },
  (t) => [index("portfolios_client_idx").on(t.clientId)],
);

export const holdings = pgTable(
  "holdings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),
    portfolioId: uuid("portfolio_id")
      .notNull()
      .references(() => portfolios.id, { onDelete: "cascade" }),
    instrumentId: uuid("instrument_id")
      .notNull()
      .references(() => instruments.id),
    quantity: num("quantity"),
    avgCost: num("avg_cost"),
    valueInr: num("value_inr"),
    asOf: date("as_of").notNull(),
    acquiredOn: date("acquired_on"),
    nriRoute: nriRoute("nri_route"),
    fundingAccount: fundingAccount("funding_account"),
  },
  (t) => [index("holdings_org_idx").on(t.orgId), index("holdings_portfolio_idx").on(t.portfolioId)],
);

// Factors
export const factors = pgTable("factors", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  category: factorCategory("category").notNull(),
});

export const instrumentFactorExposures = pgTable(
  "instrument_factor_exposures",
  {
    instrumentId: uuid("instrument_id")
      .notNull()
      .references(() => instruments.id, { onDelete: "cascade" }),
    factorId: uuid("factor_id")
      .notNull()
      .references(() => factors.id, { onDelete: "cascade" }),
    direction: exposureDirection("direction").notNull(),
    strength: integer("strength").notNull().default(2),
    rationale: text("rationale"),
    confidence: real("confidence").notNull().default(0.7),
    status: tagStatus("status").notNull().default("suggested"),
  },
  (t) => [primaryKey({ columns: [t.instrumentId, t.factorId] })],
);

// Events and impacts
export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: eventType("type").notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
    sourceName: text("source_name").notNull(),
    sourceUrl: text("source_url"),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
    severity: integer("severity").notNull().default(1),
    severityReason: text("severity_reason"),
    dedupeHash: text("dedupe_hash").notNull().unique(),
    clusterId: uuid("cluster_id"),
    raw: jsonb("raw"),
    status: eventStatus("status").notNull().default("new"),
    // Set for workspace scenarios and private company news to scope visibility.
    createdByOrgId: uuid("created_by_org_id").references(() => orgs.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [index("events_published_idx").on(t.publishedAt), index("events_status_idx").on(t.status)],
);

export const eventEntities = pgTable(
  "event_entities",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    instrumentId: uuid("instrument_id")
      .notNull()
      .references(() => instruments.id, { onDelete: "cascade" }),
    relation: entityRelation("relation").notNull().default("subject"),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.instrumentId] })],
);

export const eventFactors = pgTable(
  "event_factors",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    factorId: uuid("factor_id")
      .notNull()
      .references(() => factors.id, { onDelete: "cascade" }),
    direction: moveDirection("direction").notNull(),
    magnitude: integer("magnitude").notNull().default(2),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.factorId] })],
);

export const impacts = pgTable(
  "impacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    exposureInr: num("exposure_inr").notNull(),
    exposurePct: num("exposure_pct").notNull(),
    matchedVia: matchedVia("matched_via").notNull(),
    details: jsonb("details").notNull(),
    isMaterial: boolean("is_material").notNull().default(false),
    seenAt: timestamp("seen_at", { withTimezone: true }),
    pinned: boolean("pinned").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    unique("impacts_event_client").on(t.eventId, t.clientId),
    index("impacts_org_idx").on(t.orgId),
  ],
);

export const impactCards = pgTable(
  "impact_cards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "cascade" }),
    body: jsonb("body").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    compliancePassed: boolean("compliance_passed").notNull(),
    fallbackUsed: boolean("fallback_used").notNull(),
    seenAt: timestamp("seen_at", { withTimezone: true }),
    pinned: boolean("pinned").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    unique("impact_cards_scope").on(t.orgId, t.eventId, t.clientId).nullsNotDistinct(),
    index("impact_cards_org_idx").on(t.orgId),
  ],
);

export const clientNotes = pgTable(
  "client_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").references(() => events.id, { onDelete: "set null" }),
    bodyMd: text("body_md").notNull(),
    status: noteStatus("status").notNull().default("draft"),
    model: text("model"),
    fallbackUsed: boolean("fallback_used").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("client_notes_org_idx").on(t.orgId)],
);

// Macro
export const macroSeries = pgTable("macro_series", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  unit: text("unit").notNull(),
  source: macroSource("source").notNull(),
  moveRule: jsonb("move_rule").notNull(),
  factorSlug: text("factor_slug"),
});

export const macroObservations = pgTable(
  "macro_observations",
  {
    seriesId: uuid("series_id")
      .notNull()
      .references(() => macroSeries.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    value: num("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.seriesId, t.date] })],
);

// NRI
export const taxRules = pgTable(
  "tax_rules",
  {
    key: text("key").notNull(),
    value: jsonb("value").notNull(),
    effectiveFrom: date("effective_from").notNull(),
    note: text("note"),
  },
  (t) => [primaryKey({ columns: [t.key, t.effectiveFrom] })],
);

// Ops
export const jobRuns = pgTable(
  "job_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    job: text("job").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    status: text("status").notNull().default("running"),
    counts: jsonb("counts"),
    error: text("error"),
  },
  (t) => [index("job_runs_started_idx").on(t.startedAt)],
);

export const llmAuditLog = pgTable(
  "llm_audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").references(() => orgs.id, { onDelete: "cascade" }),
    purpose: text("purpose").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    inputHash: text("input_hash").notNull(),
    output: jsonb("output"),
    blockedTerms: text("blocked_terms").array().notNull().default([]),
    passed: boolean("passed").notNull(),
    fallbackUsed: boolean("fallback_used").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("llm_audit_created_idx").on(t.createdAt)],
);
