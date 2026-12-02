import { parse } from "date-fns";
import { z } from "zod";
import { fetchSource } from "@/lib/ingestion/normalize";
import type { PriceProvider, InstrumentClose } from "./provider";

const amount = z.coerce.number().positive();
export class AmfiNavProvider implements PriceProvider {
  constructor(private readonly mappings: { id: string; amfiCode: string | null; isin: string | null }[]) {}

  async getCloses(ids: string[], from: string, to: string): Promise<InstrumentClose[]> {
    const selected = this.mappings.filter((row) => ids.includes(row.id));
    if (!selected.length) return [];
    const byCode = new Map(selected.filter((item) => item.amfiCode).map((item) => [item.amfiCode, item.id]));
    const byIsin = new Map(selected.filter((item) => item.isin).map((item) => [item.isin, item.id]));
    const file = await (await fetchSource("https://www.amfiindia.com/spages/NAVAll.txt", "AMFI")).text();
    return file.split(/\r?\n/).flatMap((line) => {
      const columns = line.split(";").map((text) => text.trim());
      if (columns.length < 6 || !/^\d+$/.test(columns[0])) return [];
      const instrumentId = byIsin.get(columns[1]) ?? byIsin.get(columns[2]) ?? byCode.get(columns[0]);
      if (!instrumentId) return [];
      const rawDate = columns.at(-1)!;
      const rawAmount = amount.safeParse(columns.at(-2));
      const date = parse(rawDate, "dd-MMM-yyyy", new Date());
      if (!rawAmount.success || !Number.isFinite(date.valueOf())) return [];
      const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      return day >= from && day <= to ? [{ instrumentId, date: day, close: rawAmount.data, source: "amfi" }] : [];
    });
  }
}
