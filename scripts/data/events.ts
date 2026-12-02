import type { events } from "@/lib/db/schema";

type SampleEvent = {
  key: string;
  daysAgo: number;
  type: typeof events.$inferSelect.type;
  title: string;
  summary: string;
  severity: number;
  factors?: [slug: string, direction: "up" | "down" | "uncertain"][];
  symbols?: string[];
};

export const sampleEvents: SampleEvent[] = [
  { key: "brent", daysAgo: 0, type: "macro", title: "Brent crude rises 8.2% in five days", summary: "Brent rose 8.2% over five sessions in this sample scenario. The move coincided with disruptions to shipping in the region.", severity: 3, factors: [["crude_oil", "up"], ["middle_east_conflict", "up"]] },
  { key: "rates", daysAgo: 0, type: "regulatory", title: "RBI keeps the policy rate unchanged", summary: "The RBI kept its policy rate unchanged in this sample release. The decision leaves the reference rate for floating loans at its prior level.", severity: 2, factors: [["india_policy_rate", "uncertain"]] },
  { key: "tariffs", daysAgo: 0, type: "geopolitical", title: "US announces review of pharmaceutical tariffs", summary: "A sample US filing opens a review of pharmaceutical import duties. The scope includes selected generic medicines.", severity: 3, factors: [["us_tariffs", "up"]] },
  { key: "fx", daysAgo: 0, type: "macro", title: "Rupee weakens against the US dollar", summary: "The rupee moved 1.1% lower against the dollar in this sample release. Dollar-denominated revenue and expenses translate at a different exchange rate.", severity: 2, factors: [["usd_inr", "up"]] },
  { key: "bank", daysAgo: 0, type: "corporate_filing", title: "HDFC Bank files its quarterly results", summary: "In this sample filing, HDFC Bank published quarterly deposits and credit figures. The disclosure includes growth in retail deposits.", severity: 2, symbols: ["HDFCBANK"] },
  { key: "fda", daysAgo: 2, type: "regulatory", title: "USFDA issues a warning letter after site inspection", summary: "A sample warning letter cites documentation gaps at a pharmaceutical facility. The letter sets a timeline for the company response.", severity: 2, factors: [["usfda_regulation", "up"]], symbols: ["DRREDDY"] },
  { key: "sebi", daysAgo: 3, type: "regulatory", title: "SEBI circulates derivatives position limits", summary: "A sample SEBI circular describes revised reporting thresholds for index derivatives. The schedule is set out in the circular.", severity: 2, factors: [["sebi_market_rules", "up"]] },
  { key: "pledge", daysAgo: 4, type: "corporate_filing", title: "Promoter discloses an increase in pledged shares", summary: "The company reported an increase in pledged shares in this sample filing. The disclosure records the updated percentage of the promoter stake.", severity: 2, symbols: ["VEDL"] },
  { key: "monsoon", daysAgo: 5, type: "macro", title: "Monsoon forecast points to above average rainfall", summary: "A sample forecast projects above average rainfall for the season. The forecast describes regional variation across agricultural districts.", severity: 2, factors: [["monsoon_rural_demand", "up"]] },
  { key: "shipping", daysAgo: 6, type: "geopolitical", title: "Shipping routes change after Middle East disruption", summary: "Some vessels changed routes in this sample news report. The route changes lengthened journeys through the region.", severity: 2, factors: [["middle_east_conflict", "up"]] },
  { key: "it", daysAgo: 7, type: "corporate_filing", title: "HCLTech announces a US software services agreement", summary: "HCLTech announced a multiyear services agreement in this sample disclosure. The contract covers cloud operations and application support.", severity: 2, symbols: ["HCLTECH"], factors: [["us_it_demand", "up"]] },
  { key: "steel", daysAgo: 9, type: "macro", title: "Regional steel prices ease", summary: "Regional steel prices fell in this sample data release. The decline followed softer spot demand.", severity: 2, factors: [["steel_metals_prices", "down"]] },
  { key: "gst", daysAgo: 10, type: "regulatory", title: "GST Council publishes changes to vehicle categories", summary: "A sample bulletin lists revised vehicle categories and effective dates. The changes apply to selected vehicles.", severity: 2, factors: [["gst_changes", "up"]] },
  { key: "defence", daysAgo: 12, type: "corporate_filing", title: "Bharat Electronics discloses a defence order", summary: "Bharat Electronics reported an equipment order in this sample filing. The order covers communications systems.", severity: 2, symbols: ["BEL"], factors: [["defence_spending", "up"]] },
  { key: "earlier-oil", daysAgo: 29, type: "macro", title: "Brent rises after a production update", summary: "Brent moved higher in this sample historical release. The update cited lower production volumes.", severity: 2, factors: [["crude_oil", "up"]] },
];
