// Estimated look-through for funds without a disclosed portfolio. Pure: decides what a fund
// most likely holds from its name, AMFI category and stated benchmark. No database access.

/** NSE indices with verified constituent files (nsearchives.nseindia.com/content/indices/<file>.csv). */
export const INDICES = {
  nifty50: { name: "NIFTY 50", file: "ind_nifty50list" },
  nifty50eq: { name: "NIFTY 50 Equal Weight", file: "ind_nifty50list", equalWeight: true },
  niftynext50: { name: "NIFTY Next 50", file: "ind_niftynext50list" },
  nifty100: { name: "NIFTY 100", file: "ind_nifty100list" },
  nifty200: { name: "NIFTY 200", file: "ind_nifty200list" },
  nifty500: { name: "NIFTY 500", file: "ind_nifty500list" },
  totalmarket: { name: "NIFTY Total Market", file: "ind_niftytotalmarket_list" },
  largemidcap250: { name: "NIFTY LargeMidcap 250", file: "ind_niftylargemidcap250list" },
  midcap50: { name: "NIFTY Midcap 50", file: "ind_niftymidcap50list" },
  midcap100: { name: "NIFTY Midcap 100", file: "ind_niftymidcap100list" },
  midcap150: { name: "NIFTY Midcap 150", file: "ind_niftymidcap150list" },
  smallcap100: { name: "NIFTY Smallcap 100", file: "ind_niftysmallcap100list" },
  smallcap250: { name: "NIFTY Smallcap 250", file: "ind_niftysmallcap250list" },
  microcap250: { name: "NIFTY Microcap 250", file: "ind_niftymicrocap250_list" },
  bank: { name: "NIFTY Bank", file: "ind_niftybanklist" },
  privatebank: { name: "NIFTY Private Bank", file: "ind_nifty_privatebanklist" },
  psubank: { name: "NIFTY PSU Bank", file: "ind_niftypsubanklist" },
  finance: { name: "NIFTY Financial Services", file: "ind_niftyfinancelist" },
  financeexbank: { name: "NIFTY Financial Services ex-Bank", file: "ind_niftyfinancialservicesexbank_list" },
  it: { name: "NIFTY IT", file: "ind_niftyitlist" },
  digital: { name: "NIFTY India Digital", file: "ind_niftyindiadigital_list" },
  pharma: { name: "NIFTY Pharma", file: "ind_niftypharmalist" },
  healthcare: { name: "NIFTY Healthcare", file: "ind_niftyhealthcarelist" },
  metal: { name: "NIFTY Metal", file: "ind_niftymetallist" },
  realty: { name: "NIFTY Realty", file: "ind_niftyrealtylist" },
  fmcg: { name: "NIFTY FMCG", file: "ind_niftyfmcglist" },
  auto: { name: "NIFTY Auto", file: "ind_niftyautolist" },
  energy: { name: "NIFTY Energy", file: "ind_niftyenergylist" },
  oilgas: { name: "NIFTY Oil and Gas", file: "ind_niftyoilgaslist" },
  infra: { name: "NIFTY Infrastructure", file: "ind_niftyinfralist" },
  consumption: { name: "NIFTY India Consumption", file: "ind_niftyconsumptionlist" },
  durables: { name: "NIFTY Consumer Durables", file: "ind_niftyconsumerdurableslist" },
  media: { name: "NIFTY Media", file: "ind_niftymedialist" },
  cpse: { name: "NIFTY CPSE", file: "ind_niftycpselist" },
  pse: { name: "NIFTY PSE", file: "ind_niftypselist" },
  mnc: { name: "NIFTY MNC", file: "ind_niftymnclist" },
  commodities: { name: "NIFTY Commodities", file: "ind_niftycommoditieslist" },
  defence: { name: "NIFTY India Defence", file: "ind_niftyindiadefence_list" },
  manufacturing: { name: "NIFTY India Manufacturing", file: "ind_niftyindiamanufacturing_list" },
  tourism: { name: "NIFTY India Tourism", file: "ind_niftyindiatourism_list" },
  momentum30: { name: "NIFTY200 Momentum 30", file: "ind_nifty200Momentum30_list" },
  quality30: { name: "NIFTY200 Quality 30", file: "ind_nifty200Quality30_list" },
  value30: { name: "NIFTY200 Value 30", file: "ind_nifty200Value30_list" },
  lowvol30: { name: "NIFTY100 Low Volatility 30", file: "ind_Nifty100LowVolatility30list" },
  alpha50: { name: "NIFTY Alpha 50", file: "ind_nifty_Alpha_Index" },
  value20: { name: "NIFTY50 Value 20", file: "ind_Nifty50_Value20" },
  divopp50: { name: "NIFTY Dividend Opportunities 50", file: "ind_niftydivopp50list" },
  midcapquality50: { name: "NIFTY Midcap150 Quality 50", file: "ind_niftymidcap150quality50list" },
  midcapmomentum50: { name: "NIFTY Midcap150 Momentum 50", file: "ind_niftymidcap150momentum50_list" },
} as const satisfies Record<string, { name: string; file: string; equalWeight?: boolean }>;
export type IndexKey = keyof typeof INDICES;

/** Asset classes with nothing to look through. Each is a leaf in the exposure tree. */
export const BUCKETS = {
  gold: { name: "Gold", type: "other", sector: "Gold" },
  silver: { name: "Silver", type: "other", sector: "Silver" },
  debt: { name: "Indian debt", type: "bond", sector: "Debt" },
  gsec: { name: "Government securities", type: "bond", sector: "Government securities" },
  cash: { name: "Cash and liquid funds", type: "cash", sector: "Cash" },
  international: { name: "International equity", type: "other", sector: "International equity" },
  alternatives: { name: "Alternative investments", type: "other", sector: "Alternatives" },
  indianEquity: { name: "Indian equity (not broken down)", type: "other", sector: "Indian equity" },
} as const satisfies Record<string, { name: string; type: "other" | "bond" | "cash"; sector: string }>;
export type BucketKey = keyof typeof BUCKETS;

export type EstimatePart = { index: IndexKey; weightPct: number } | { bucket: BucketKey; weightPct: number };
export type EstimatePlan = { parts: EstimatePart[]; basis: string };

const norm = (text: string) => ` ${text.toLowerCase().replace(/nifty(\d)/g, "nifty $1").replace(/[^a-z0-9&]+/g, " ").replace(/\s+/g, " ").trim()} `;

// Most specific first. Matched against the fund name plus its stated benchmark.
const INDEX_PATTERNS: [RegExp, IndexKey][] = [
  [/ midcap ?150 quality ?50 /, "midcapquality50"],
  [/ midcap ?150 momentum ?50 /, "midcapmomentum50"],
  [/ next ?50 | junior /, "niftynext50"],
  [/ sensex next 50 /, "niftynext50"],
  [/ (nifty )?50 equal | eql wgt | equal weight /, "nifty50eq"],
  [/ 50 value ?20 | value 20 /, "value20"],
  [/ momentum ?30 /, "momentum30"],
  [/ quality ?30 /, "quality30"],
  [/ value ?30 /, "value30"],
  [/ low vol(atility)? /, "lowvol30"],
  [/ alpha /, "alpha50"],
  [/ dividend opportunities /, "divopp50"],
  [/ private bank /, "privatebank"],
  [/ psu bank /, "psubank"],
  [/ financial services ex ?bank /, "financeexbank"],
  [/ financial services | banking (and|&) financial | financial /, "finance"],
  [/ bank(s|ing)? /, "bank"],
  [/ digital /, "digital"],
  [/ it | information technology | technology | tech /, "it"],
  [/ pharma /, "pharma"],
  [/ health ?care | healthcare /, "healthcare"],
  [/ metal /, "metal"],
  [/ realty | real estate | housing /, "realty"],
  [/ fmcg /, "fmcg"],
  [/ consumer durables /, "durables"],
  [/ auto(mobile|motive)? /, "auto"],
  [/ oil (and|&) gas /, "oilgas"],
  [/ energy | power /, "energy"],
  [/ infra(structure)? /, "infra"],
  [/ consumption | consumer /, "consumption"],
  [/ media /, "media"],
  [/ cpse /, "cpse"],
  [/ psu | pse | public sector | bharat 22 /, "pse"],
  [/ mnc /, "mnc"],
  [/ commodit(y|ies) | natural resources /, "commodities"],
  [/ defence /, "defence"],
  [/ manufactur(ing|e) /, "manufacturing"],
  [/ tourism /, "tourism"],
  [/ midcap ?50 /, "midcap50"],
  [/ midcap ?100 | midcap select /, "midcap100"],
  [/ midcap ?150 | mid ?cap /, "midcap150"],
  [/ smallcap ?100 /, "smallcap100"],
  [/ smallcap ?250 | small ?cap /, "smallcap250"],
  [/ micro ?cap /, "microcap250"],
  [/ large ?midcap ?250 | large (&|and) mid ?cap /, "largemidcap250"],
  [/ total market /, "totalmarket"],
  [/ (nifty|bse|s&p bse) 500 /, "nifty500"],
  [/ nifty 200 /, "nifty200"],
  [/ nifty 100 | msci india | top 100 /, "nifty100"],
  [/ sensex | nifty 50 | nifty | bse 30 /, "nifty50"],
];

export function resolveIndex(text: string): IndexKey | null {
  const value = norm(text);
  return INDEX_PATTERNS.find(([pattern]) => pattern.test(value))?.[1] ?? null;
}

const SECTORAL_DEFAULT: IndexKey = "nifty500";

function equity(index: IndexKey, weightPct: number): EstimatePart { return { index, weightPct }; }
function bucket(key: BucketKey, weightPct: number): EstimatePart { return { bucket: key, weightPct }; }

function describe(parts: EstimatePart[]) {
  return parts.map((part) => `${"index" in part ? INDICES[part.index].name : BUCKETS[part.bucket].name}${parts.length > 1 ? ` ${part.weightPct}%` : ""}`).join(", ");
}

function plan(parts: EstimatePart[], prefix = "Estimated from"): EstimatePlan {
  return { parts, basis: `${prefix} ${describe(parts)}` };
}

/**
 * Decide a fund's estimated holdings. Always returns a plan; the last resort is an asset class
 * bucket, so no fund is ever left without an exposure line.
 */
export function estimatePlan(fund: { name: string; type: string; category?: string | null; benchmark?: string | null }): EstimatePlan {
  const text = `${fund.name} ${fund.benchmark ?? ""}`;
  const t = norm(text);
  const category = norm(fund.category ?? "");

  if (fund.type === "aif") return plan([bucket("alternatives", 100)]);
  if (/ gold /.test(t)) return plan([bucket("gold", 100)]);
  if (/ silver /.test(t)) return plan([bucket("silver", 100)]);
  if (/ overseas | fof overseas /.test(category) || / nasdaq | s&p 500 | s and p 500 | nyse | fang | hang seng | us (specific|equity|bluechip)|global | international | world | emerging market| greater china | japan | taiwan | europe| euro stoxx /.test(t)) {
    if (!/ msci india /.test(t)) return plan([bucket("international", 100)]);
  }

  // Debt and cash like funds.
  const debtCategory = / debt | income | gilt | fixed term | liquid | overnight | money market /.test(category);
  if (/ arbitrage /.test(category) || / arbitrage /.test(t)) return plan([bucket("cash", 100)]);
  if (/ liquid | overnight | money market | 1d rate | 1 d rate | ultra short /.test(t) || / liquid | overnight | money market /.test(category)) return plan([bucket("cash", 100)]);
  if (/ gilt | g sec | gsec | government securities | sdl | constant maturity /.test(t) || / gilt /.test(category)) return plan([bucket("gsec", 100)]);
  if (debtCategory || / bharat bond | corporate bond | credit risk | banking (and|&) psu debt | floater | floating | dynamic bond | target maturity | crisil .*(bond|debt)| bond /.test(t)) return plan([bucket("debt", 100)]);

  // Hybrid and allocation funds: split equity and debt by their typical mandate.
  if (/ hybrid | asset allocation | equity savings | balanced advantage | life cycle | retirement | children /.test(category) || / balanced advantage | dynamic asset | multi asset | equity savings /.test(t)) {
    const share =
      / multi asset /.test(category + t) ? [equity("nifty500", 60), bucket("debt", 25), bucket("gold", 15)]
        : / conservative /.test(category) ? [equity("nifty500", 25), bucket("debt", 75)]
          : / equity savings /.test(category + t) ? [equity("nifty500", 35), bucket("debt", 65)]
            : / balanced advantage | dynamic asset /.test(category + t) ? [equity("nifty500", 60), bucket("debt", 40)]
              : / balanced hybrid /.test(category) ? [equity("nifty500", 50), bucket("debt", 50)]
                : / aggressive /.test(category) ? [equity("nifty500", 75), bucket("debt", 25)]
                  : [equity("nifty500", 65), bucket("debt", 35)];
    return plan(share, "Estimated mandate:");
  }

  const index = resolveIndex(text);
  const passive = fund.type === "etf" || / index fund| etf | index /.test(t) || / index funds | etfs /.test(category);
  if (passive && index) return plan([equity(index, 100)], "Tracks");

  if (fund.type === "pms_strategy") return plan([equity(index ?? "nifty500", 100)], "Estimated from");

  // Active equity funds: their category benchmark, or the theme in their name.
  const byCategory: [RegExp, IndexKey][] = [
    [/ large (&|and) mid /, "largemidcap250"],
    [/ large cap /, "nifty100"],
    [/ mid cap /, "midcap150"],
    [/ small cap /, "smallcap250"],
  ];
  const fromCategory = byCategory.find(([pattern]) => pattern.test(category))?.[1];
  if (fromCategory) return plan([equity(fromCategory, 100)], "Estimated from category benchmark");
  if (/ sectoral | thematic /.test(category)) return plan([equity(index ?? SECTORAL_DEFAULT, 100)], "Estimated from theme benchmark");
  if (/ equity | elss | flexi | multi cap | focused | value | contra | dividend yield /.test(category)) return plan([equity("nifty500", 100)], "Estimated from category benchmark");
  if (index) return plan([equity(index, 100)], "Estimated from");
  if (fund.type === "mf" || fund.type === "etf") return plan([equity("nifty500", 100)], "Estimated from");
  return plan([bucket("indianEquity", 100)]);
}
