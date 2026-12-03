REVOKE UPDATE ON public.orgs FROM authenticated;--> statement-breakpoint
GRANT UPDATE (name, sebi_reg_no, materiality_threshold_pct) ON public.orgs TO authenticated;--> statement-breakpoint

REVOKE INSERT, UPDATE, DELETE ON public.impacts FROM authenticated;--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON public.impact_cards FROM authenticated;--> statement-breakpoint
GRANT UPDATE (seen_at, pinned) ON public.impact_cards TO authenticated;--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON public.client_notes FROM authenticated;--> statement-breakpoint
GRANT UPDATE (body_md, status, updated_at) ON public.client_notes TO authenticated;--> statement-breakpoint

ALTER POLICY portfolios_org ON public.portfolios WITH CHECK (
  public.is_org_member(org_id) AND EXISTS (
    SELECT 1 FROM public.clients c WHERE c.id = portfolios.client_id AND c.org_id = portfolios.org_id
  )
);--> statement-breakpoint
ALTER POLICY holdings_org ON public.holdings WITH CHECK (
  public.is_org_member(org_id) AND public.instrument_visible(instrument_id) AND EXISTS (
    SELECT 1 FROM public.portfolios p WHERE p.id = holdings.portfolio_id AND p.org_id = holdings.org_id
  )
);
