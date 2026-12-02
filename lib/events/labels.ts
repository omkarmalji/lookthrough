import type { EngineEvent } from "@/lib/engine/types";

export const eventLabels: Record<EngineEvent["type"], string> = {
  corporate_filing: "Company filing", regulatory: "Regulation", macro: "Macro",
  news: "News", geopolitical: "Geopolitics", manual: "Scenario",
};

export const severityLabel: Record<number, string> = { 1: "Low", 2: "Moderate", 3: "High" };

export const eventRules: Record<EngineEvent["type"], string> = {
  corporate_filing: "border-l-brand", regulatory: "border-l-chart-2", macro: "border-l-caution",
  news: "border-l-chart-4", geopolitical: "border-l-chart-2", manual: "border-l-chart-3",
};
