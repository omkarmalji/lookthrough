ALTER TYPE "public"."constituent_source" ADD VALUE 'estimate';--> statement-breakpoint
ALTER TABLE "instruments" ADD COLUMN "synthetic" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "instruments" ADD COLUMN "benchmark" text;