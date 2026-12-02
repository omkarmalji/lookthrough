import YahooFinance from "yahoo-finance2";
import { flags } from "@/lib/env";
import { addDaysIso } from "@/lib/format/dates";
import type { InstrumentClose, PriceProvider } from "./provider";

export class YahooProvider implements PriceProvider {
  constructor(private readonly mappings: { id: string; nseSymbol: string | null }[]) {}

  async getCloses(ids: string[], from: string, to: string): Promise<InstrumentClose[]> {
    if (!flags.unlicensedPrices()) return [];
    const yahoo = new YahooFinance({ suppressNotices: ["yahooSurvey", "ripHistorical"] });
    const requested = new Set(ids);
    const closes: InstrumentClose[] = [];
    for (const item of this.mappings.filter((row) => row.nseSymbol && requested.has(row.id))) {
      const result = await yahoo.chart(`${item.nseSymbol}.NS`, { period1: from, period2: addDaysIso(to, 1), interval: "1d" });
      closes.push(...result.quotes.flatMap(({ date, close }) => {
        const day = date.toISOString().slice(0, 10);
        return typeof close === "number" && close > 0 && day >= from && day <= to
          ? [{ instrumentId: item.id, date: day, close, source: "yahoo" as const }] : [];
      }));
    }
    return closes;
  }
}
