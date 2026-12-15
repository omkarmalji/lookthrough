import YahooFinance from "yahoo-finance2";
import { addDaysIso } from "@/lib/format/dates";
import { closeInInr, type FxRates } from "./fx";
import type { InstrumentClose } from "./provider";
import type { QuoteCurrency } from "./quote-settings";

export type YahooMapping = { id: string; symbol: string; currency: QuoteCurrency };

export class YahooProvider {
  constructor(private readonly mappings: YahooMapping[], private readonly fx: FxRates) {}

  async getCloses(from: string, to: string) {
    const quiet = () => {};
    const yahoo = new YahooFinance({
      suppressNotices: ["yahooSurvey", "ripHistorical"],
      logger: { info: quiet, warn: quiet, error: quiet, debug: quiet, dir: quiet },
    });
    const rows: InstrumentClose[] = [];
    let failed = 0;
    for (const [symbol, mappings] of Map.groupBy(this.mappings, (row) => row.symbol)) {
      try {
        const result = await yahoo.chart(symbol, { period1: from, period2: addDaysIso(to, 1), interval: "1d" });
        for (const { date, close } of result.quotes) {
          const day = date.toISOString().slice(0, 10);
          if (typeof close !== "number" || !Number.isFinite(close) || close <= 0 || day < from || day > to) continue;
          for (const { id, currency } of mappings) {
            const inr = closeInInr({ date: day, close }, currency, this.fx);
            if (inr !== null) rows.push({ instrumentId: id, date: day, close: inr, source: "yahoo" });
          }
        }
      } catch {
        failed++;
      }
    }
    return { rows, failed };
  }
}
