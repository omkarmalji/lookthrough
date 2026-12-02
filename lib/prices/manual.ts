import type { PriceProvider, InstrumentClose } from "./provider";
import type { holdings } from "@/lib/db/schema";

export class ManualProvider implements PriceProvider {
  constructor(private readonly rows: Pick<typeof holdings.$inferSelect, "instrumentId" | "asOf" | "quantity" | "valueInr">[]) {}

  async getCloses(ids: string[], from: string, to: string): Promise<InstrumentClose[]> {
    const requested = new Set(ids);
    return this.rows.flatMap(({ instrumentId, asOf, quantity, valueInr }) =>
      requested.has(instrumentId) && asOf >= from && asOf <= to && quantity && valueInr != null
        ? [{ instrumentId, date: asOf, close: valueInr / quantity, source: "manual" }] : [],
    );
  }
}
