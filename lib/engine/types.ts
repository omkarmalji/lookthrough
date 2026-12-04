// Plain data shapes the engine works on. No database access in lib/engine.

export type InstrumentType =
  | "equity_listed"
  | "etf"
  | "mf"
  | "pms_strategy"
  | "aif"
  | "unlisted_equity"
  | "bond"
  | "cash"
  | "other";

export interface InstrumentLite {
  id: string;
  name: string;
  type: InstrumentType;
  sector: string | null;
  industry: string | null;
}

export interface ConstituentLite {
  parentId: string;
  childId: string;
  weightPct: number;
  asOf: string; // yyyy-MM-dd
  /** Derived from an index or category benchmark rather than disclosed. */
  estimated?: boolean;
}

export interface HoldingValue {
  holdingId: string;
  instrumentId: string;
  valueInr: number;
}

export interface FactorTag {
  instrumentId: string;
  factorId: string;
  direction: "positive" | "negative" | "mixed";
  strength: number;
  status: "suggested" | "approved" | "rejected";
}

export interface FactorLite {
  id: string;
  slug: string;
  name: string;
}

/** One underlying exposure after look-through. */
export interface LookthroughLine {
  /** Underlying company id, or null for an unmapped bucket. */
  underlyingInstrumentId: string | null;
  /** For unmapped buckets: the parent whose weight was not covered. */
  unmappedParentId?: string;
  /** Weight a disclosure leaves uncovered (cash, receivables), as opposed to a fund with no breakdown. */
  residual?: boolean;
  name: string;
  valueInr: number;
  /** Readable routes, e.g. "Direct" or "Parag Parikh Flexi Cap". */
  paths: string[];
  /** Value split by route (same keys as paths). */
  bySource: Record<string, number>;
}

export interface EngineEvent {
  id: string;
  type: "corporate_filing" | "regulatory" | "macro" | "news" | "geopolitical" | "manual";
  severity: number;
  entityInstrumentIds: string[];
  factors: { factorId: string; direction: "up" | "down" | "uncertain"; magnitude: number }[];
}
