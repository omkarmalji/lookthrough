CREATE TABLE "dealer_quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"instrument_id" uuid NOT NULL,
	"site" text NOT NULL,
	"url" text NOT NULL,
	"price" numeric NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"observed_on" date GENERATED ALWAYS AS ((observed_at at time zone 'Asia/Kolkata')::date) STORED NOT NULL,
	"flagged" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dealer_quotes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "private_company_profiles" (
	"instrument_id" uuid PRIMARY KEY NOT NULL,
	"legal_name" text,
	"cin" text,
	"isin" text,
	"sector" text,
	"website" text,
	"ipo_status" text DEFAULT 'private' NOT NULL,
	"drhp_filed_on" date,
	"listed_symbol" text,
	"rating_agency" text,
	"rating" text,
	"rating_date" date,
	"rating_url" text,
	"revenue_cr" numeric,
	"pat_cr" numeric,
	"financials_period" text,
	"financials_source_url" text,
	"peers" text[] DEFAULT '{}' NOT NULL,
	"quote_sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"track_public" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "private_company_profiles_ipo_status_check" CHECK ("private_company_profiles"."ipo_status" in ('private', 'drhp_filed', 'listed'))
);
--> statement-breakpoint
ALTER TABLE "private_company_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dealer_quotes" ADD CONSTRAINT "dealer_quotes_instrument_id_instruments_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "public"."instruments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "private_company_profiles" ADD CONSTRAINT "private_company_profiles_instrument_id_instruments_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "public"."instruments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dealer_quotes_instrument_site_day_idx" ON "dealer_quotes" USING btree ("instrument_id","site","observed_on");--> statement-breakpoint
CREATE POLICY "dealer_quotes_read" ON "dealer_quotes" AS PERMISSIVE FOR SELECT TO "authenticated" USING (public.is_org_member((select i.owner_org_id from public.instruments i where i.id = "dealer_quotes"."instrument_id")));--> statement-breakpoint
CREATE POLICY "dealer_quotes_owner_write" ON "dealer_quotes" AS PERMISSIVE FOR ALL TO "authenticated" USING (public.is_org_owner((select i.owner_org_id from public.instruments i join public.orgs o on o.id = i.owner_org_id where i.id = "dealer_quotes"."instrument_id" and not o.is_demo))) WITH CHECK (public.is_org_owner((select i.owner_org_id from public.instruments i join public.orgs o on o.id = i.owner_org_id where i.id = "dealer_quotes"."instrument_id" and not o.is_demo)));--> statement-breakpoint
CREATE POLICY "private_company_profiles_read" ON "private_company_profiles" AS PERMISSIVE FOR SELECT TO "authenticated" USING (public.is_org_member((select i.owner_org_id from public.instruments i where i.id = "private_company_profiles"."instrument_id")));--> statement-breakpoint
CREATE POLICY "private_company_profiles_owner_write" ON "private_company_profiles" AS PERMISSIVE FOR ALL TO "authenticated" USING (public.is_org_owner((select i.owner_org_id from public.instruments i join public.orgs o on o.id = i.owner_org_id where i.id = "private_company_profiles"."instrument_id" and not o.is_demo))) WITH CHECK (public.is_org_owner((select i.owner_org_id from public.instruments i join public.orgs o on o.id = i.owner_org_id where i.id = "private_company_profiles"."instrument_id" and not o.is_demo)));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.private_company_profiles, public.dealer_quotes TO authenticated;
