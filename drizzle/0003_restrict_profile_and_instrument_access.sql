REVOKE UPDATE ON public.profiles FROM authenticated;--> statement-breakpoint
GRANT UPDATE (full_name) ON public.profiles TO authenticated;--> statement-breakpoint

ALTER POLICY constituents_read ON public.instrument_constituents USING (
  public.instrument_visible(parent_instrument_id) AND public.instrument_visible(child_instrument_id)
);--> statement-breakpoint
ALTER POLICY prices_read ON public.prices USING (public.instrument_visible(instrument_id));--> statement-breakpoint
ALTER POLICY unlisted_quotes_read ON public.unlisted_quotes USING (public.instrument_visible(instrument_id));--> statement-breakpoint
ALTER POLICY ife_read ON public.instrument_factor_exposures USING (public.instrument_visible(instrument_id));--> statement-breakpoint
ALTER POLICY event_entities_read ON public.event_entities USING (
  public.event_visible(event_id) AND public.instrument_visible(instrument_id)
);
