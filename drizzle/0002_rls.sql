-- Helper functions. SECURITY DEFINER so policies on memberships never recurse.
CREATE OR REPLACE FUNCTION public.is_org_member(p_org uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.memberships m WHERE m.org_id = p_org AND m.user_id = auth.uid());
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.is_org_owner(p_org uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.memberships m WHERE m.org_id = p_org AND m.user_id = auth.uid() AND m.role = 'owner');
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.instrument_visible(p_instrument uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.instruments i
    WHERE i.id = p_instrument AND (i.owner_org_id IS NULL OR public.is_org_member(i.owner_org_id))
  );
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.event_visible(p_event uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.events e
    WHERE e.id = p_event AND (e.created_by_org_id IS NULL OR public.is_org_member(e.created_by_org_id))
  );
$$;--> statement-breakpoint

ALTER TABLE public.orgs ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.instruments ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.instrument_constituents ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.prices ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.unlisted_quotes ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.portfolios ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.holdings ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.factors ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.instrument_factor_exposures ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.event_entities ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.event_factors ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.impacts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.impact_cards ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.client_notes ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.macro_series ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.macro_observations ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.tax_rules ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.job_runs ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.llm_audit_log ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE POLICY orgs_select ON public.orgs FOR SELECT TO authenticated USING (public.is_org_member(id));--> statement-breakpoint
CREATE POLICY orgs_update ON public.orgs FOR UPDATE TO authenticated USING (public.is_org_owner(id)) WITH CHECK (public.is_org_owner(id));--> statement-breakpoint
CREATE POLICY memberships_select ON public.memberships FOR SELECT TO authenticated USING (user_id = auth.uid());--> statement-breakpoint
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated USING (user_id = auth.uid());--> statement-breakpoint
CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());--> statement-breakpoint

CREATE POLICY clients_org ON public.clients FOR ALL TO authenticated USING (public.is_org_member(org_id)) WITH CHECK (public.is_org_member(org_id));--> statement-breakpoint
CREATE POLICY portfolios_org ON public.portfolios FOR ALL TO authenticated USING (public.is_org_member(org_id)) WITH CHECK (public.is_org_member(org_id));--> statement-breakpoint
CREATE POLICY holdings_org ON public.holdings FOR ALL TO authenticated USING (public.is_org_member(org_id)) WITH CHECK (public.is_org_member(org_id));--> statement-breakpoint
CREATE POLICY impacts_org ON public.impacts FOR ALL TO authenticated USING (public.is_org_member(org_id)) WITH CHECK (public.is_org_member(org_id));--> statement-breakpoint
CREATE POLICY impact_cards_org ON public.impact_cards FOR ALL TO authenticated USING (public.is_org_member(org_id)) WITH CHECK (public.is_org_member(org_id));--> statement-breakpoint
CREATE POLICY client_notes_org ON public.client_notes FOR ALL TO authenticated USING (public.is_org_member(org_id)) WITH CHECK (public.is_org_member(org_id));--> statement-breakpoint
CREATE POLICY llm_audit_org ON public.llm_audit_log FOR SELECT TO authenticated USING (org_id IS NOT NULL AND public.is_org_member(org_id));--> statement-breakpoint

CREATE POLICY instruments_read ON public.instruments FOR SELECT TO authenticated USING (owner_org_id IS NULL OR public.is_org_member(owner_org_id));--> statement-breakpoint
CREATE POLICY constituents_read ON public.instrument_constituents FOR SELECT TO authenticated USING (public.instrument_visible(parent_instrument_id));--> statement-breakpoint
CREATE POLICY prices_read ON public.prices FOR SELECT TO authenticated USING (true);--> statement-breakpoint
CREATE POLICY unlisted_quotes_read ON public.unlisted_quotes FOR SELECT TO authenticated USING (true);--> statement-breakpoint
CREATE POLICY factors_read ON public.factors FOR SELECT TO authenticated USING (true);--> statement-breakpoint
CREATE POLICY ife_read ON public.instrument_factor_exposures FOR SELECT TO authenticated USING (true);--> statement-breakpoint
CREATE POLICY events_read ON public.events FOR SELECT TO authenticated USING (created_by_org_id IS NULL OR public.is_org_member(created_by_org_id));--> statement-breakpoint
CREATE POLICY event_entities_read ON public.event_entities FOR SELECT TO authenticated USING (public.event_visible(event_id));--> statement-breakpoint
CREATE POLICY event_factors_read ON public.event_factors FOR SELECT TO authenticated USING (public.event_visible(event_id));--> statement-breakpoint
CREATE POLICY macro_series_read ON public.macro_series FOR SELECT TO authenticated USING (true);--> statement-breakpoint
CREATE POLICY macro_obs_read ON public.macro_observations FOR SELECT TO authenticated USING (true);--> statement-breakpoint
CREATE POLICY tax_rules_read ON public.tax_rules FOR SELECT TO authenticated USING (true);--> statement-breakpoint

GRANT USAGE ON SCHEMA public TO authenticated;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;--> statement-breakpoint
GRANT USAGE ON SCHEMA extensions TO authenticated;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS instruments_name_trgm ON public.instruments USING gin (name extensions.gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS events_title_trgm ON public.events USING gin (title extensions.gin_trgm_ops);
