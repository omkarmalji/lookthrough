import Papa from "papaparse";
import { z } from "zod";
import { istDateString } from "@/lib/format/dates";

// Mirrors the instrument_type enum. Kept here so client components can import this file without the DB schema.
export const holdingKinds = ["equity_listed", "etf", "mf", "pms_strategy", "aif", "unlisted_equity", "bond", "cash", "other"] as const;
export type HoldingKind = typeof holdingKinds[number];

/** Kinds that exist in the shared instrument master. Unmatched rows of other kinds become private instruments. */
export const masterKinds: readonly HoldingKind[] = ["equity_listed", "etf", "mf"];

export const importRow = z.object({
  line: z.number().int().positive(),
  client: z.string().trim().max(120),
  symbol: z.string().trim().min(1).max(180),
  quantity: z.number().positive().nullable(),
  avgCost: z.number().nonnegative().nullable(),
  valueInr: z.number().nonnegative(),
  acquiredOn: z.iso.date().nullable(),
  asOf: z.iso.date().optional(),
  // Holdings template only.
  account: z.string().trim().min(1).max(180).optional(),
  label: z.string().trim().min(1).max(180).optional(),
  kind: z.enum(holdingKinds).optional(),
  sector: z.string().trim().max(160).optional(),
  // Foreign currency holdings: INR stays the primary value; these explain how it was derived.
  currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  currencyValue: z.number().nonnegative().optional(),
  fxRate: z.number().positive().optional(),
});

export const brokers = ["Generic", "Zerodha", "Groww", "CAS", "Template"] as const;
export type Broker = typeof brokers[number];
export type ImportRow = z.infer<typeof importRow>;
export type InstrumentPick = { id: string; name: string; isin: string | null; nseSymbol: string | null };
export type ReviewRow = ImportRow & { instrument: InstrumentPick | null; suggested?: boolean; private?: boolean };
export type Review = { source: Broker; rows: ReviewRow[]; errors: string[]; reviewWarning?: boolean };

export const MAX_ROWS = 500;

function header(key: string) {
  return key.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function numeric(text: string | undefined): number | null {
  if (!text?.trim()) return null;
  const parsed = Number(text.replace(/[\s,₹]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Holdings template: the same columns as the PMS back office template, so a file filled
 * for that portal imports unchanged. ISIN or symbol and Client are optional extras.
 */
export const templateColumns = [
  "Account", "Investment", "Investment type", "Current value (INR)", "Amount invested (INR)", "Units",
  "Owner", "Sector", "Notes", "Statement date", "ISIN or symbol", "Client",
  "Currency", "Current value (currency)", "FX rate (INR)",
] as const;

/** Investment type labels accepted in the template, in the order the instructions list them. */
export const investmentTypes: readonly (readonly [label: string, kind: HoldingKind])[] = [
  ["Stock", "equity_listed"],
  ["Equity ETF", "etf"],
  ["Equity fund", "mf"],
  ["International ETF", "etf"],
  ["International fund", "mf"],
  ["US stock / ETF", "other"],
  ["Gold ETF", "etf"],
  ["Gold fund", "mf"],
  ["Sovereign Gold Bond", "bond"],
  ["Silver ETF", "etf"],
  ["Debt ETF", "etf"],
  ["Debt fund", "mf"],
  ["Bond / NCD", "bond"],
  ["REIT / InvIT", "other"],
  ["Structured product", "other"],
  ["Unlisted shares", "unlisted_equity"],
  ["Cash", "cash"],
  ["PMS strategy", "pms_strategy"],
  ["AIF", "aif"],
];

const typeAliases: Record<string, HoldingKind> = {
  ...Object.fromEntries(investmentTypes.map(([label, kind]) => [header(label), kind])),
  equity: "equity_listed", listed_equity: "equity_listed", share: "equity_listed", shares: "equity_listed",
  etf: "etf", mutual_fund: "mf", mf: "mf", pms: "pms_strategy", unlisted: "unlisted_equity", bond: "bond", ncd: "bond",
};

export function investmentKind(label: string): HoldingKind | null {
  return typeAliases[header(label)] ?? null;
}

const templateFields: Record<string, string> = {
  account: "account", account_name: "account",
  investment: "name", investment_name: "name", holding: "name",
  investment_type: "type", instrument_type: "type",
  current_value_inr: "value", current_value: "value", market_value: "value",
  amount_invested_inr: "cost", amount_invested: "cost",
  units: "units", owner: "owner", sector: "sector", notes: "note", statement_date: "date",
  isin_or_symbol: "symbol", isin: "symbol", symbol: "symbol", client: "client", client_name: "client",
  currency: "currency", original_currency: "currency",
  current_value_currency: "fxvalue", value_in_currency: "fxvalue", original_value: "fxvalue",
  fx_rate_inr: "fxrate", fx_rate: "fxrate", inr_per_unit: "fxrate",
};

/** A foreign amount converted at the given rupees per unit, to the paisa. */
export const toInr = (amount: number, rate: number) => Math.round(amount * rate * 100) / 100;

function isTemplate(fields: string[]) {
  return fields.includes("investment_type") && fields.some((key) => templateFields[key] === "value");
}

function templateAmount(text: string | undefined): number | null | "invalid" {
  const value = text?.trim().replace(/^(INR|₹)\s*/i, "") ?? "";
  if (!value) return null;
  if (!/^\d[\d,]*(\.\d+)?$/.test(value)) return "invalid";
  return Number(value.replace(/,/g, ""));
}

function parseTemplate(records: Record<string, string>[], fields: string[], errors: string[]) {
  const columns = fields.map((key) => templateFields[key]);
  const unknown = fields.filter((_, index) => !columns[index]);
  if (unknown.length) errors.push(`Unknown columns: ${unknown.join(", ")}. Keep the template headers unchanged.`);
  if (new Set(columns.filter(Boolean)).size !== columns.filter(Boolean).length) errors.push("A template column is repeated.");
  if (!["account", "name", "type", "value"].every((field) => columns.includes(field))) {
    errors.push("The template needs Account, Investment, Investment type and Current value (INR) columns.");
  }
  if (errors.length) return [];
  const today = istDateString();
  const seen = new Set<string>();
  return records.flatMap((raw, index): ImportRow[] => {
    const line = index + 2;
    const record = Object.fromEntries(fields.map((key) => [templateFields[key], raw[key]?.trim() ?? ""]));
    const fail = (message: string) => { errors.push(`Row ${line}: ${message}`); return []; };
    if (!record.account || !record.name || !record.type) return fail("Account, Investment and Investment type are required.");
    if (/^SAMPLE\b/i.test(record.name)) return fail("replace the sample investment with real client data.");
    const kind = investmentKind(record.type);
    if (!kind) return fail(`"${record.type}" is not a supported investment type. Use a type listed in the instructions.`);
    let value = templateAmount(record.value);
    const cost = templateAmount(record.cost), units = templateAmount(record.units);
    const currency = (record.currency || "INR").toUpperCase();
    let fx: { currency: string; currencyValue: number; fxRate: number } | undefined;
    if (!/^[A-Z]{3}$/.test(currency)) return fail("Currency must be a three letter code such as USD, or blank for rupees.");
    if (currency === "INR") {
      if (record.fxvalue || record.fxrate) return fail("leave Current value (currency) and FX rate (INR) blank for rupee holdings.");
    } else {
      const foreign = templateAmount(record.fxvalue), rate = templateAmount(record.fxrate);
      if (foreign === null || foreign === "invalid" || rate === null || rate === "invalid" || rate === 0) {
        return fail(`a ${currency} holding needs Current value (currency) and FX rate (INR, rupees per ${currency}) as plain numbers.`);
      }
      const converted = toInr(foreign, rate);
      if (value === null) value = converted;
      else if (value !== "invalid" && Math.abs(value - converted) > 1) {
        return fail(`Current value (INR) ${value} is not ${foreign} ${currency} at ${rate}, which is ${converted}. Leave it blank to have it calculated.`);
      }
      fx = { currency, currencyValue: foreign, fxRate: rate };
    }
    if (value === null || value === "invalid") return fail("enter Current value (INR) as a plain number, without formulas or lakh and crore abbreviations.");
    if (cost === "invalid" || units === "invalid") return fail("Amount invested and Units must be plain numbers or left blank.");
    if (units === 0) return fail("Units must be more than zero, or left blank.");
    if (record.date && (!/^\d{4}-\d{2}-\d{2}$/.test(record.date) || Number.isNaN(Date.parse(record.date))
      || new Date(record.date).toISOString().slice(0, 10) !== record.date)) return fail("use YYYY-MM-DD for Statement date.");
    if (record.date > today) return fail("Statement date cannot be in the future.");
    const identity = [record.client, record.account, record.name, kind].map((part) => (part ?? "").toLowerCase()).join("\u0000");
    if (seen.has(identity)) return fail("this investment is repeated in the same account. Combine its rows or correct the account or name.");
    seen.add(identity);
    const result = importRow.safeParse({
      line, client: record.client ?? "", symbol: record.symbol || record.name,
      quantity: units, valueInr: value, acquiredOn: null, asOf: record.date || undefined,
      // Amount invested is a total. Per unit cost is only known when units are given; a blank cost stays unknown.
      avgCost: cost !== null && units !== null ? cost / units : null,
      account: record.account, label: record.name, kind, sector: record.sector || undefined, ...fx,
    });
    return result.success ? [result.data] : fail("a name or value is too long.");
  });
}

export function parseHoldingsCsv(content: string) {
  const parsed = Papa.parse<Record<string, string>>(content.replace(/^\uFEFF/, ""), { header: true, skipEmptyLines: "greedy", transformHeader: header });
  const fields = parsed.meta.fields ?? [];
  const source: Broker = isTemplate(fields) ? "Template" : fields.includes("symbol_or_isin") ? "Generic"
    : fields.some((key) => ["stock_name", "stock_symbol", "groww_symbol", "average_buy_price"].includes(key)) ? "Groww"
      : fields.includes("instrument") || fields.includes("qty_available") ? "Zerodha" : "Generic";
  const errors = parsed.errors.map((error) => `Row ${(error.row ?? 0) + 2}: ${error.message}`).slice(0, 30);
  if (parsed.data.length > MAX_ROWS) errors.push(`Files can contain up to ${MAX_ROWS} holdings.`);
  const records = parsed.data.slice(0, MAX_ROWS);
  if (source === "Template") return { source, rows: parseTemplate(records, fields, errors), errors } as const;
  const rows = records.flatMap((record, index) => {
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
    if (result.success && quantity !== null) return [result.data];
    errors.push(`Row ${line}: provide an identifier, positive quantity, and last price or current value. Dates should be YYYY-MM-DD.`);
    return [];
  });
  return { source, rows, errors } as const;
}

export const genericTemplateCsv = "client_name,symbol_or_isin,quantity,avg_cost,last_price,acquired_on\nExample Client,HDFCBANK,100,1500,1600,2025-04-01\n";
