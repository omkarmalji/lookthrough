import type { InstrumentType } from "@/lib/engine/types";

export const assetLabels: Record<InstrumentType, string> = {
  equity_listed: "Listed shares", etf: "ETFs", mf: "Mutual funds", pms_strategy: "PMS strategies",
  aif: "AIFs", unlisted_equity: "Unlisted shares", bond: "Bonds", cash: "Cash", other: "Other assets",
};
