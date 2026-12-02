import Papa from "papaparse";
import { z } from "zod";

export const importRow = z.object({
  line: z.number().int().positive(),
  client: z.string().trim().max(120),
  symbol: z.string().trim().min(1).max(160),
  quantity: z.number().positive(),
  avgCost: z.number().nonnegative().nullable(),
  valueInr: z.number().nonnegative(),
  acquiredOn: z.iso.date().nullable(),
  asOf: z.iso.date().optional(),
});

export const brokers = ["Generic", "Zerodha", "Groww", "CAS"] as const;
export type Broker = typeof brokers[number];
export type ImportRow = z.infer<typeof importRow>;
export type InstrumentPick = { id: string; name: string; isin: string | null; nseSymbol: string | null };
export type ReviewRow = ImportRow & { instrument: InstrumentPick | null };
export type Review = { source: Broker; rows: ReviewRow[]; errors: string[]; reviewWarning?: boolean };

function header(key: string) {
  return key.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function numeric(text: string | undefined): number | null {
  if (!text?.trim()) return null;
  const parsed = Number(text.replace(/[\s,₹]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseHoldingsCsv(content: string) {
  const parsed = Papa.parse<Record<string, string>>(content, { header: true, skipEmptyLines: "greedy", transformHeader: header });
  const fields = parsed.meta.fields ?? [];
  const source = fields.includes("symbol_or_isin") ? "Generic"
    : fields.some((key) => ["stock_name", "stock_symbol", "groww_symbol", "average_buy_price"].includes(key)) ? "Groww"
      : fields.includes("instrument") || fields.includes("qty_available") ? "Zerodha" : "Generic";
  const errors = parsed.errors.map((error) => `Row ${(error.row ?? 0) + 2}: ${error.message}`).slice(0, 30);
  if (parsed.data.length > 500) errors.push("Files can contain up to 500 holdings.");
  const rows = parsed.data.slice(0, 500).flatMap((record, index) => {
    const line = index + 2;
    const quantity = numeric(record.quantity ?? record.qty_available ?? record.qty ?? record.total_quantity);
    const avgCost = numeric(record.avg_cost ?? record.avg_price ?? record.average_price ?? record.average_buy_price ?? record.avg_buy_price);
    const lastPrice = numeric(record.last_price ?? record.ltp ?? record.current_price ?? record.market_price ?? record.price);
    const statement = numeric(record.value_inr ?? record.current_value ?? record.market_value);
    const result = importRow.safeParse({
      line, client: record.client_name ?? "",
      symbol: [record.isin, record.symbol_or_isin, record.symbol, record.stock_symbol, record.instrument, record.stock_name, record.company_name, record.scheme_name].find((value) => value?.trim()) ?? "",
      quantity, avgCost, valueInr: lastPrice != null && quantity != null ? lastPrice * quantity : statement,
      acquiredOn: record.acquired_on?.trim() || null,
    });
    if (result.success) return [result.data];
    errors.push(`Row ${line}: provide an identifier, positive quantity, and last price or current value. Dates should be YYYY-MM-DD.`);
    return [];
  });
  return { source, rows, errors } as const;
}

export const templateCsv = "client_name,symbol_or_isin,quantity,avg_cost,last_price,acquired_on\nExample Client,HDFCBANK,100,1500,1600,2025-04-01\n";
