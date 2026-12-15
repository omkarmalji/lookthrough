ALTER TABLE "instruments" ADD COLUMN "quote_symbol" text;--> statement-breakpoint
ALTER TABLE "instruments" ADD COLUMN "quote_currency" text;--> statement-breakpoint
ALTER TABLE "instruments" ADD CONSTRAINT "instruments_private_quote_check" CHECK (
      ("instruments"."quote_symbol" is null and "instruments"."quote_currency" is null) or
      ("instruments"."owner_org_id" is not null and "instruments"."quote_symbol" is not null and
        "instruments"."quote_symbol" ~ '^[A-Za-z0-9.=^-]{1,20}$' and
        "instruments"."quote_currency" is not null and "instruments"."quote_currency" in ('INR', 'USD', 'EUR'))
    );--> statement-breakpoint
INSERT INTO "macro_series" ("code", "name", "unit", "source", "move_rule")
VALUES ('DEXUSEU', 'EUR / USD', 'USD per EUR', 'fred', '{"window_days":5,"pct":1}')
ON CONFLICT ("code") DO NOTHING;
