import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { prices } from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db/client";
import type { PriceProvider } from "./provider";

export class DemoProvider implements PriceProvider {
  constructor(private readonly db: DbOrTx) {}

  async getCloses(ids: string[], from: string, to: string) {
    if (!ids.length) return [];
    const rows = await this.db.select().from(prices).where(and(
      eq(prices.source, "demo"), inArray(prices.instrumentId, ids), gte(prices.date, from), lte(prices.date, to),
    )).orderBy(prices.date);
    return rows.map(({ instrumentId, date, close }) => ({ instrumentId, date, close, source: "demo" as const }));
  }
}
