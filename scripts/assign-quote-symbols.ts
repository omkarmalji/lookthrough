import "@/lib/env-load";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { closeDb } from "@/lib/db/client";
import { assignInstrumentQuotes } from "@/lib/db/queries/instrument-quotes";
import { quoteCurrency, quoteSymbol } from "@/lib/prices/quote-settings";

const input = z.array(z.strictObject({
  org_email: z.email().trim().toLowerCase(),
  instrument_name: z.string().min(1),
  quote_symbol: quoteSymbol,
  quote_currency: quoteCurrency,
}));

async function main() {
  const path = process.argv[2];
  if (!path || process.argv.length !== 3) throw new Error("Expected a JSON file path.");
  const rows = input.parse(JSON.parse(await readFile(path, "utf8")));
  const count = await assignInstrumentQuotes(rows.map(({ quote_symbol, quote_currency, ...match }) => ({
    ...match, quoteSymbol: quote_symbol, quoteCurrency: quote_currency,
  })));
  await closeDb();
  console.log(count);
}

void main().catch(async () => {
  await closeDb().catch(() => {});
  console.error("Quote symbol assignment failed.");
  process.exitCode = 1;
});
