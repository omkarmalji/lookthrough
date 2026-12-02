import type { PricePoint } from "@/lib/engine/analogues";

export interface InstrumentClose extends PricePoint {
  instrumentId: string;
  source: "demo" | "amfi" | "manual" | "yahoo";
}

export interface PriceProvider {
  getCloses(instrumentIds: string[], from: string, to: string): Promise<InstrumentClose[]>;
}
