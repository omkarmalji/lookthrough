CREATE TYPE "public"."constituent_source" AS ENUM('amc_disclosure', 'pms_factsheet', 'aif_statement', 'manual');--> statement-breakpoint
CREATE TYPE "public"."entity_relation" AS ENUM('subject', 'mentioned');--> statement-breakpoint
CREATE TYPE "public"."event_status" AS ENUM('new', 'classified', 'matched', 'ignored');--> statement-breakpoint
CREATE TYPE "public"."event_type" AS ENUM('corporate_filing', 'regulatory', 'macro', 'news', 'geopolitical', 'manual');--> statement-breakpoint
CREATE TYPE "public"."exposure_direction" AS ENUM('positive', 'negative', 'mixed');--> statement-breakpoint
CREATE TYPE "public"."factor_category" AS ENUM('commodity', 'currency', 'rates', 'macro', 'geopolitical', 'regulatory', 'sector_demand');--> statement-breakpoint
CREATE TYPE "public"."funding_account" AS ENUM('NRE', 'NRO', 'FCNR');--> statement-breakpoint
CREATE TYPE "public"."instrument_type" AS ENUM('equity_listed', 'etf', 'mf', 'pms_strategy', 'aif', 'unlisted_equity', 'bond', 'cash', 'other');--> statement-breakpoint
CREATE TYPE "public"."macro_source" AS ENUM('fred', 'manual');--> statement-breakpoint
CREATE TYPE "public"."matched_via" AS ENUM('direct', 'lookthrough', 'factor');--> statement-breakpoint
CREATE TYPE "public"."member_role" AS ENUM('owner', 'analyst');--> statement-breakpoint
CREATE TYPE "public"."move_direction" AS ENUM('up', 'down', 'uncertain');--> statement-breakpoint
CREATE TYPE "public"."note_status" AS ENUM('draft', 'final');--> statement-breakpoint
CREATE TYPE "public"."nri_route" AS ENUM('repatriable', 'non_repatriable');--> statement-breakpoint
CREATE TYPE "public"."org_type" AS ENUM('individual', 'pms', 'ria');--> statement-breakpoint
CREATE TYPE "public"."portfolio_source" AS ENUM('cas', 'broker_csv', 'manual', 'pms_statement', 'aif_statement');--> statement-breakpoint
CREATE TYPE "public"."residency" AS ENUM('resident', 'nri', 'oci');--> statement-breakpoint
CREATE TYPE "public"."tag_status" AS ENUM('suggested', 'approved', 'rejected');--> statement-breakpoint
CREATE TABLE "client_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"event_id" uuid,
	"body_md" text NOT NULL,
	"status" "note_status" DEFAULT 'draft' NOT NULL,
	"model" text,
	"fallback_used" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"residency" "residency" DEFAULT 'resident' NOT NULL,
	"country_code" text DEFAULT 'IN' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_entities" (
	"event_id" uuid NOT NULL,
	"instrument_id" uuid NOT NULL,
	"relation" "entity_relation" DEFAULT 'subject' NOT NULL,
	CONSTRAINT "event_entities_event_id_instrument_id_pk" PRIMARY KEY("event_id","instrument_id")
);
--> statement-breakpoint
CREATE TABLE "event_factors" (
	"event_id" uuid NOT NULL,
	"factor_id" uuid NOT NULL,
	"direction" "move_direction" NOT NULL,
	"magnitude" integer DEFAULT 2 NOT NULL,
	CONSTRAINT "event_factors_event_id_factor_id_pk" PRIMARY KEY("event_id","factor_id")
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "event_type" NOT NULL,
	"title" text NOT NULL,
	"summary" text,
	"source_name" text NOT NULL,
	"source_url" text,
	"published_at" timestamp with time zone NOT NULL,
	"severity" integer DEFAULT 1 NOT NULL,
	"severity_reason" text,
	"dedupe_hash" text NOT NULL,
	"cluster_id" uuid,
	"raw" jsonb,
	"status" "event_status" DEFAULT 'new' NOT NULL,
	"created_by_org_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_dedupe_hash_unique" UNIQUE("dedupe_hash")
);
--> statement-breakpoint
CREATE TABLE "factors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"category" "factor_category" NOT NULL,
	CONSTRAINT "factors_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "holdings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"portfolio_id" uuid NOT NULL,
	"instrument_id" uuid NOT NULL,
	"quantity" numeric,
	"avg_cost" numeric,
	"value_inr" numeric,
	"as_of" date NOT NULL,
	"acquired_on" date,
	"nri_route" "nri_route",
	"funding_account" "funding_account"
);
--> statement-breakpoint
CREATE TABLE "impact_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"client_id" uuid,
	"body" jsonb NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"compliance_passed" boolean NOT NULL,
	"fallback_used" boolean NOT NULL,
	"seen_at" timestamp with time zone,
	"pinned" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "impact_cards_scope" UNIQUE NULLS NOT DISTINCT("org_id","event_id","client_id")
);
--> statement-breakpoint
CREATE TABLE "impacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"exposure_inr" numeric NOT NULL,
	"exposure_pct" numeric NOT NULL,
	"matched_via" "matched_via" NOT NULL,
	"details" jsonb NOT NULL,
	"is_material" boolean DEFAULT false NOT NULL,
	"seen_at" timestamp with time zone,
	"pinned" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "impacts_event_client" UNIQUE("event_id","client_id")
);
--> statement-breakpoint
CREATE TABLE "instrument_constituents" (
	"parent_instrument_id" uuid NOT NULL,
	"child_instrument_id" uuid NOT NULL,
	"weight_pct" numeric NOT NULL,
	"as_of" date NOT NULL,
	"source" "constituent_source" DEFAULT 'manual' NOT NULL,
	CONSTRAINT "instrument_constituents_parent_instrument_id_child_instrument_id_as_of_pk" PRIMARY KEY("parent_instrument_id","child_instrument_id","as_of")
);
--> statement-breakpoint
CREATE TABLE "instrument_factor_exposures" (
	"instrument_id" uuid NOT NULL,
	"factor_id" uuid NOT NULL,
	"direction" "exposure_direction" NOT NULL,
	"strength" integer DEFAULT 2 NOT NULL,
	"rationale" text,
	"confidence" real DEFAULT 0.7 NOT NULL,
	"status" "tag_status" DEFAULT 'suggested' NOT NULL,
	CONSTRAINT "instrument_factor_exposures_instrument_id_factor_id_pk" PRIMARY KEY("instrument_id","factor_id")
);
--> statement-breakpoint
CREATE TABLE "instruments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "instrument_type" NOT NULL,
	"name" text NOT NULL,
	"isin" text,
	"nse_symbol" text,
	"bse_code" text,
	"amfi_code" text,
	"sector" text,
	"industry" text,
	"owner_org_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "instruments_isin_unique" UNIQUE("isin")
);
--> statement-breakpoint
CREATE TABLE "job_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"status" text DEFAULT 'running' NOT NULL,
	"counts" jsonb,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "llm_audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid,
	"purpose" text NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"input_hash" text NOT NULL,
	"output" jsonb,
	"blocked_terms" text[] DEFAULT '{}' NOT NULL,
	"passed" boolean NOT NULL,
	"fallback_used" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "macro_observations" (
	"series_id" uuid NOT NULL,
	"date" date NOT NULL,
	"value" numeric NOT NULL,
	CONSTRAINT "macro_observations_series_id_date_pk" PRIMARY KEY("series_id","date")
);
--> statement-breakpoint
CREATE TABLE "macro_series" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"source" "macro_source" NOT NULL,
	"move_rule" jsonb NOT NULL,
	"factor_slug" text,
	CONSTRAINT "macro_series_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"user_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"role" "member_role" DEFAULT 'owner' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memberships_user_id_org_id_pk" PRIMARY KEY("user_id","org_id")
);
--> statement-breakpoint
CREATE TABLE "orgs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"type" "org_type" NOT NULL,
	"sebi_reg_no" text,
	"materiality_threshold_pct" numeric DEFAULT 2 NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portfolios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"name" text NOT NULL,
	"source" "portfolio_source" NOT NULL,
	"as_of" date NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prices" (
	"instrument_id" uuid NOT NULL,
	"date" date NOT NULL,
	"close" numeric NOT NULL,
	"source" text NOT NULL,
	CONSTRAINT "prices_unique" UNIQUE("instrument_id","date","source")
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"full_name" text,
	"is_platform_admin" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tax_rules" (
	"key" text NOT NULL,
	"value" jsonb NOT NULL,
	"effective_from" date NOT NULL,
	"note" text,
	CONSTRAINT "tax_rules_key_effective_from_pk" PRIMARY KEY("key","effective_from")
);
--> statement-breakpoint
CREATE TABLE "unlisted_quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"instrument_id" uuid NOT NULL,
	"source_name" text NOT NULL,
	"source_url" text,
	"price" numeric NOT NULL,
	"observed_on" date NOT NULL
);
--> statement-breakpoint
ALTER TABLE "client_notes" ADD CONSTRAINT "client_notes_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_notes" ADD CONSTRAINT "client_notes_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_notes" ADD CONSTRAINT "client_notes_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_entities" ADD CONSTRAINT "event_entities_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_entities" ADD CONSTRAINT "event_entities_instrument_id_instruments_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "public"."instruments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_factors" ADD CONSTRAINT "event_factors_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_factors" ADD CONSTRAINT "event_factors_factor_id_factors_id_fk" FOREIGN KEY ("factor_id") REFERENCES "public"."factors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_created_by_org_id_orgs_id_fk" FOREIGN KEY ("created_by_org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holdings" ADD CONSTRAINT "holdings_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holdings" ADD CONSTRAINT "holdings_portfolio_id_portfolios_id_fk" FOREIGN KEY ("portfolio_id") REFERENCES "public"."portfolios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holdings" ADD CONSTRAINT "holdings_instrument_id_instruments_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "public"."instruments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "impact_cards" ADD CONSTRAINT "impact_cards_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "impact_cards" ADD CONSTRAINT "impact_cards_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "impact_cards" ADD CONSTRAINT "impact_cards_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "impacts" ADD CONSTRAINT "impacts_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "impacts" ADD CONSTRAINT "impacts_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "impacts" ADD CONSTRAINT "impacts_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instrument_constituents" ADD CONSTRAINT "instrument_constituents_parent_instrument_id_instruments_id_fk" FOREIGN KEY ("parent_instrument_id") REFERENCES "public"."instruments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instrument_constituents" ADD CONSTRAINT "instrument_constituents_child_instrument_id_instruments_id_fk" FOREIGN KEY ("child_instrument_id") REFERENCES "public"."instruments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instrument_factor_exposures" ADD CONSTRAINT "instrument_factor_exposures_instrument_id_instruments_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "public"."instruments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instrument_factor_exposures" ADD CONSTRAINT "instrument_factor_exposures_factor_id_factors_id_fk" FOREIGN KEY ("factor_id") REFERENCES "public"."factors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruments" ADD CONSTRAINT "instruments_owner_org_id_orgs_id_fk" FOREIGN KEY ("owner_org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "llm_audit_log" ADD CONSTRAINT "llm_audit_log_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "macro_observations" ADD CONSTRAINT "macro_observations_series_id_macro_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."macro_series"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolios" ADD CONSTRAINT "portfolios_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolios" ADD CONSTRAINT "portfolios_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prices" ADD CONSTRAINT "prices_instrument_id_instruments_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "public"."instruments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unlisted_quotes" ADD CONSTRAINT "unlisted_quotes_instrument_id_instruments_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "public"."instruments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "client_notes_org_idx" ON "client_notes" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "clients_org_idx" ON "clients" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "events_published_idx" ON "events" USING btree ("published_at");--> statement-breakpoint
CREATE INDEX "events_status_idx" ON "events" USING btree ("status");--> statement-breakpoint
CREATE INDEX "holdings_org_idx" ON "holdings" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "holdings_portfolio_idx" ON "holdings" USING btree ("portfolio_id");--> statement-breakpoint
CREATE INDEX "impact_cards_org_idx" ON "impact_cards" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "impacts_org_idx" ON "impacts" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "constituents_child_idx" ON "instrument_constituents" USING btree ("child_instrument_id");--> statement-breakpoint
CREATE INDEX "instruments_symbol_idx" ON "instruments" USING btree ("nse_symbol");--> statement-breakpoint
CREATE INDEX "instruments_owner_idx" ON "instruments" USING btree ("owner_org_id");--> statement-breakpoint
CREATE INDEX "job_runs_started_idx" ON "job_runs" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "llm_audit_created_idx" ON "llm_audit_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "portfolios_client_idx" ON "portfolios" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "prices_date_idx" ON "prices" USING btree ("date");