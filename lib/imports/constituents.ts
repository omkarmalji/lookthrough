import Papa from "papaparse";
import { z } from "zod";

export const constituentInput = z.object({
  name: z.string().trim().min(1).max(160),
  isin: z.string().trim().length(12).nullable(),
  weight_pct: z.number().positive().max(100),
});

export function parseConstituents(content: string) {
  const rows = Papa.parse<string[]>(content, { skipEmptyLines: "greedy" }).data;
  return z.array(constituentInput).max(50).refine(
    (items) => items.reduce((sum, item) => sum + item.weight_pct, 0) <= 100.0000001,
    "Constituent weights must total at most 100%.",
  ).safeParse(rows.flatMap(([identifier, weight], index) => {
    if (index === 0 && /^(name|isin|symbol|company)$/i.test(identifier.trim())) return [];
    return [{ name: identifier, isin: /^IN[A-Z0-9]{10}$/i.test(identifier.trim()) ? identifier.trim().toUpperCase() : null, weight_pct: weight?.trim() ? Number(weight.trim().replace(/%$/, "")) : NaN }];
  }));
}
