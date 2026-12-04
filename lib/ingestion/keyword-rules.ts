const keywords: Record<string, RegExp> = {
  crude_oil: /\bbrent\b|\bcrude\b|\bopec\b|jet fuel|\bwti\b|oil prices?|oil (supply|output|production|exports?|imports?)/,
  natural_gas: /natural gas|\blng\b/,
  usd_inr: /usd[ /-]*inr|\brupee\b|dollar index/,
  us_rates: /federal reserve|fed funds|u\.s\. treasury|us treasury|treasury yields?|\bfomc\b|\bpowell\b|\bsofr\b|\bfed (rate|cut|cuts|hike|hikes|holds?|meeting|minutes|chair|policy)\b|\bus (interest )?rates?\b/,
  india_policy_rate: /repo rate|monetary policy committee|policy rate/,
  india_inflation: /india.{0,24}inflation|consumer price index/,
  india_bond_yields: /g-sec|india.{0,20}bond yields/,
  us_tariffs: /tariff|import dut(y|ies)/,
  china_supply_chain: /china.{0,24}(supply|export|import)|chinese supply/,
  middle_east_conflict: /middle east|west asia|strait of hormuz|red sea|\biran\b|\bisrael\b|\bgaza\b|hezbollah|houthis?|\byemen\b/,
  russia_sanctions: /russia.{0,30}(sanction|price cap)|sanction.{0,30}russia|russian oil/,
  armed_conflict: /(?<!\b(civil|revolutionary|price|trade|culture|bidding|talent|word|star|turf|format|console|streaming) )\bwars?\b|\bmissiles?\b|air ?strikes?|drone (attack|strike)s?|cease-?fire|invasion|\binvade[sd]?\b|military (escalation|offensive|operation|action|strikes?)|\btroops\b|shelling|hostilities|\bnato\b|ukraine|taiwan strait|line of control|india.{0,12}pakistan|pakistan.{0,12}india|border (clash|tension)s?/,
  us_economy: /\bu\.?s\.? (jobs|payrolls|inflation|cpi|gdp|economy|recession|retail sales|consumer spending|growth)\b|non-?farm payrolls|jobless claims/,
  global_equity_markets: /wall street|s&p 500|\bnasdaq\b|dow jones|\bnikkei\b|hang seng|global (markets?|stocks|equities|sell-?off)|world markets|\bvix\b/,
  monsoon_rural_demand: /monsoon|rural demand|rainfall forecast/,
  govt_capex: /capital expenditure|infrastructure budget|union budget/,
  defence_spending: /defence (order|budget|spending)|military contract/,
  us_it_demand: /h-1b|software services|technology spending|it services/,
  usfda_regulation: /usfda|\bus fda\b|form 483|pharma.{0,12}warning letter/,
  steel_metals_prices: /steel prices?|iron ore/,
  copper_aluminium: /copper|alumini?um/,
  gold_price: /gold prices?|bullion/,
  bank_credit_growth: /bank credit growth|loan growth|lending demand/,
  rbi_banking_regulation: /rbi.{0,30}(lending|prudential|capital adequacy)|banking regulation/,
  auto_demand: /vehicle (sales|demand)|auto sales/,
  ev_transition: /electric vehicle|\bev sales\b/,
  real_estate_cycle: /housing demand|property prices|real estate/,
  power_demand: /electricity demand|power demand/,
  telecom_tariffs: /telecom tariff|mobile tariff/,
  fmcg_input_costs: /fmcg.{0,24}(costs|input)|packaging costs/,
  gst_changes: /\bgst\b|goods and services tax/,
  fii_flows: /foreign institutional investor|fii flows|\bfpi flows\b/,
  sebi_market_rules: /\bsebi\b|derivatives position|f&o/,
  pli_export_incentives: /production.linked incentive|export incentives?|\bpli\b/,
  nri_rules: /\bnri\b|repatriation|non.resident (indian|investor)/,
};

export function keywordFactors(title: string, summary: string) {
  const text = `${title} ${summary}`.toLowerCase();
  const rising = /\b(rise[sn]?|rising|rose|up|higher|increase[sd]?|hike[sd]?|surge[sd]?)\b/i.test(title);
  const falling = /\b(fall[sn]?|falling|fell|down|lower|drop[s]?|dropped|cut[s]?|decline[sd]?)\b/i.test(title);
  return Object.entries(keywords).filter(([, pattern]) => pattern.test(text)).map(([slug]) => ({
    slug, direction: rising === falling ? "uncertain" as const : rising ? "up" as const : "down" as const, magnitude: 2,
  }));
}
