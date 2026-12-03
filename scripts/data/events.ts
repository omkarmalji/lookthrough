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

// Illustrative events for the demo. The source chip labels them "Sample scenario".
export const sampleEvents: SampleEvent[] = [
  { key: "brent", daysAgo: 0, type: "macro", title: "Brent crude rises 8.2% in five days", summary: "Brent crude rose 8.2% over five sessions to its highest level in seven months. Traders cited tanker disruptions near the Strait of Hormuz and lower inventories.", severity: 3, factors: [["crude_oil", "up"], ["middle_east_conflict", "up"]] },
  { key: "rates", daysAgo: 0, type: "regulatory", title: "RBI keeps the policy rate unchanged", summary: "The Monetary Policy Committee kept the repo rate unchanged and retained its stance. The statement noted that food inflation had eased while core inflation was stable.", severity: 2, factors: [["india_policy_rate", "uncertain"]] },
  { key: "tariffs", daysAgo: 0, type: "geopolitical", title: "US announces review of pharmaceutical tariffs", summary: "The US Trade Representative opened a review of import duties on pharmaceuticals. The notice covers selected generic medicines and invites comments within 30 days.", severity: 3, factors: [["us_tariffs", "up"]] },
  { key: "fx", daysAgo: 0, type: "macro", title: "Rupee weakens against the US dollar", summary: "The rupee fell 1.1% against the US dollar over the week. Dollar revenue and dollar costs now translate at a different exchange rate.", severity: 2, factors: [["usd_inr", "up"]] },
  { key: "bank", daysAgo: 0, type: "corporate_filing", title: "HDFC Bank files its quarterly results", summary: "HDFC Bank filed its quarterly results with the exchanges. The filing reports deposit and advances figures and the net interest margin for the quarter.", severity: 2, symbols: ["HDFCBANK"] },
  { key: "fda", daysAgo: 2, type: "regulatory", title: "USFDA issues a warning letter after site inspection", summary: "The USFDA issued a warning letter to Dr. Reddy's Laboratories citing documentation gaps at one manufacturing site. The company has 15 working days to respond.", severity: 2, factors: [["usfda_regulation", "up"]], symbols: ["DRREDDY"] },
  { key: "sebi", daysAgo: 3, type: "regulatory", title: "SEBI circulates derivatives position limits", summary: "SEBI issued a circular revising position limits and reporting thresholds for index derivatives. The changes take effect in phases over the next quarter.", severity: 2, factors: [["sebi_market_rules", "up"]] },
  { key: "pledge", daysAgo: 4, type: "corporate_filing", title: "Vedanta promoter discloses an increase in pledged shares", summary: "The promoter group of Vedanta disclosed an increase in pledged shares. The filing records the updated share of the promoter stake that is encumbered.", severity: 2, symbols: ["VEDL"] },
  { key: "monsoon", daysAgo: 5, type: "macro", title: "Monsoon forecast points to above average rainfall", summary: "The IMD forecast above average monsoon rainfall for the season. The forecast notes regional variation across central and northern districts.", severity: 2, factors: [["monsoon_rural_demand", "up"]] },
  { key: "shipping", daysAgo: 6, type: "geopolitical", title: "Shipping routes change after Middle East disruption", summary: "Several container lines rerouted vessels away from the Red Sea after new disruptions. The longer route makes Asia to Europe journeys about ten days longer.", severity: 2, factors: [["middle_east_conflict", "up"]] },
  { key: "it", daysAgo: 7, type: "corporate_filing", title: "HCLTech announces a US software services agreement", summary: "HCLTech announced a multiyear services agreement with a US client. The contract covers cloud operations and application support.", severity: 2, symbols: ["HCLTECH"], factors: [["us_it_demand", "up"]] },
  { key: "steel", daysAgo: 9, type: "macro", title: "Regional steel prices ease", summary: "Hot rolled coil prices in Asia fell for a third week. Traders pointed to softer construction demand in China.", severity: 2, factors: [["steel_metals_prices", "down"]] },
  { key: "gst", daysAgo: 10, type: "regulatory", title: "GST Council publishes changes to vehicle categories", summary: "The GST Council published revised rate categories for selected vehicles. The bulletin lists the effective dates for each category.", severity: 2, factors: [["gst_changes", "up"]] },
  { key: "defence", daysAgo: 12, type: "corporate_filing", title: "Bharat Electronics discloses a defence order", summary: "Bharat Electronics disclosed an order from the defence ministry for communication systems. Deliveries are scheduled over three years.", severity: 2, symbols: ["BEL"], factors: [["defence_spending", "up"]] },
  { key: "earlier-oil", daysAgo: 29, type: "macro", title: "Brent rises after a production update", summary: "Brent crude moved higher after producers announced lower output targets for the next quarter.", severity: 2, factors: [["crude_oil", "up"]] },
];
