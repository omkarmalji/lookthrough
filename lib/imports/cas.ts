import { z } from "zod";
import { importRow, type ImportRow } from "./csv";

const optionalKey = z.string().trim().max(160).nullish();
const decimal = z.string().trim().min(1).transform(Number);
const parserOutput = z.object({
  rows: z.array(z.object({
    name: optionalKey, isin: optionalKey, amfi: optionalKey,
    quantity: decimal, value: decimal, avgCost: decimal.nullish(), asOf: z.iso.date().nullish(),
  })).max(500),
  reviewWarning: z.boolean().default(false),
});

export function casImportRows(value: unknown): { rows: (ImportRow & { keys: string[] })[]; reviewWarning: boolean } | null {
  const parsed = parserOutput.safeParse(value);
  if (!parsed.success) return null;
  const rows = parsed.data.rows.flatMap((row, index) => {
    const keys = [...new Set([row.isin, row.amfi, row.name].filter((key): key is string => !!key))];
    const result = importRow.safeParse({
      line: index + 1, client: "", symbol: keys[0] ?? "", quantity: row.quantity,
      valueInr: row.value, avgCost: row.avgCost ?? null, acquiredOn: null, asOf: row.asOf ?? undefined,
    });
    return result.success ? [{ ...result.data, keys }] : [];
  });
  return { rows, reviewWarning: parsed.data.reviewWarning || rows.length < parsed.data.rows.length };
}
