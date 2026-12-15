import "@/lib/env-load";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { closeDb } from "@/lib/db/client";
import { BootstrapMatchError, bootstrapPrivateCompanyProfiles } from "@/lib/db/queries/private-markets";
import { dealerQuoteSource } from "@/lib/private-markets/quotes";

const optionalText = z.string().trim().min(1).nullish();
const optionalDate = z.iso.date().nullish();
const optionalUrl = z.url({ protocol: /^https?$/ }).nullish();

const profile = z.strictObject({
  legal_name: optionalText,
  cin: optionalText,
  isin: optionalText,
  sector: optionalText,
  website: optionalUrl,
  ipo_status: z.enum(["private", "drhp_filed", "listed"]).optional(),
  drhp_filed_on: optionalDate,
  listed_symbol: optionalText,
  rating_agency: optionalText,
  rating: optionalText,
  rating_date: optionalDate,
  rating_url: optionalUrl,
  revenue_cr: z.number().nullish(),
  pat_cr: z.number().nullish(),
  financials_period: optionalText,
  financials_source_url: optionalUrl,
  peers: z.array(z.string().trim().min(1)).optional(),
  quote_sources: z.array(dealerQuoteSource)
    .refine((sources) => new Set(sources.map(({ site }) => site)).size === sources.length)
    .optional(),
  track_public: z.boolean().optional(),
}).transform((row) => ({
  legalName: row.legal_name,
  cin: row.cin,
  isin: row.isin,
  sector: row.sector,
  website: row.website,
  ipoStatus: row.ipo_status,
  drhpFiledOn: row.drhp_filed_on,
  listedSymbol: row.listed_symbol,
  ratingAgency: row.rating_agency,
  rating: row.rating,
  ratingDate: row.rating_date,
  ratingUrl: row.rating_url,
  revenueCr: row.revenue_cr,
  patCr: row.pat_cr,
  financialsPeriod: row.financials_period,
  financialsSourceUrl: row.financials_source_url,
  peers: row.peers,
  quoteSources: row.quote_sources,
  trackPublic: row.track_public,
}));

const input = z.array(z.strictObject({
  match: z.strictObject({ org_email: z.email().trim().toLowerCase(), instrument_name: z.string().min(1) }),
  profile,
}));

class BootstrapInputError extends Error {}

async function main() {
  const path = process.argv[2];
  if (!path || process.argv.length !== 3) throw new BootstrapInputError("Usage: pnpm private:bootstrap <file.json>");

  let json: unknown;
  try {
    json = JSON.parse(await readFile(path, "utf8"));
  } catch {
    throw new BootstrapInputError("Could not read the bootstrap file as JSON.");
  }
  const parsed = input.safeParse(json);
  if (!parsed.success) throw new BootstrapInputError("Bootstrap file has invalid fields.");

  const count = await bootstrapPrivateCompanyProfiles(parsed.data);
  console.log("Private company profiles upserted: %d", count);
}

void main().catch((error: unknown) => {
  if (error instanceof BootstrapInputError) console.error(error.message);
  else if (error instanceof BootstrapMatchError) console.error("Expected one private instrument match on row %d.", error.row);
  else console.error("Private markets bootstrap failed.");
  process.exitCode = 1;
}).finally(async () => {
  try {
    await closeDb();
  } catch {
    console.error("Could not close the database connection.");
    process.exitCode = 1;
  }
});
