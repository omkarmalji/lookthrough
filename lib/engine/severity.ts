export interface SeverityInput {
  type: "corporate_filing" | "regulatory" | "macro" | "news" | "geopolitical" | "manual";
  sourceName: string;
  title: string;
  summary?: string | null;
  /** For macro events: observed move and the rule threshold, both in percent. */
  macroMovePct?: number;
  macroRulePct?: number;
}

export interface Severity {
  severity: 1 | 2 | 3;
  reason: string;
}

const FILING_RULES: { re: RegExp; severity: 1 | 2 | 3; reason: string }[] = [
  { re: /auditor.{0,20}resign|resignation of (the )?statutory auditor/i, severity: 3, reason: "Auditor resignation" },
  { re: /default|insolvency|nclt/i, severity: 3, reason: "Default or insolvency filing" },
  { re: /warning letter|import alert|form 483|oai/i, severity: 3, reason: "USFDA regulatory action" },
  { re: /pledg/i, severity: 2, reason: "Promoter pledge change" },
  { re: /rating.{0,30}(downgrad|upgrad|revis|watch)|credit rating/i, severity: 2, reason: "Credit rating change" },
  { re: /block deal|bulk deal/i, severity: 2, reason: "Block or bulk deal" },
  { re: /financial results|quarterly results|q[1-4] results|earnings/i, severity: 2, reason: "Quarterly results" },
  { re: /order (win|inflow|received)|bags order|contract (win|award)|deal win/i, severity: 2, reason: "Large order or contract" },
  { re: /acquisition|merger|amalgamation|demerger/i, severity: 2, reason: "Corporate action" },
];

const REGULATOR_HIGH = /\b(repo rate|policy rate|monetary policy|crr|slr|f&o|derivatives?|margin rules|bans?|banned)\b/i;
/** Daily market operations and periodic reports: published every day or week, rarely news for an equity holder. */
const REGULATOR_ROUTINE = /auction result|full auction|cut-?off|money market operations|treasury bills?|t-bills?|variable rate (reverse )?repo|\bvrrr?\b|underwriting auction|sale of (government|state government) securities|ombudsman|annual report|weekly statistical|reserve money|lending and deposit rates|draft .{0,80}directions|public comments|extension of period|section 35a/i;
const NEWS_HIGH = /war|missile|strike|sanction|tariff|embargo|blockade|escalat/i;
/** Daily market wraps and tip lists touch every holding through factors but say nothing specific. */
const MARKET_WRAP = /\b(sensex|nifty)\b.{0,40}\b(ends?|closes?|closing|falls?|rises?|gains?|drops?|jumps?|slips?|settles?|opens?|trades?|points?|declines?|rebounds?|rall(y|ies)|surges?|tumbles?|plunges?|climbs?|extends?)\b|stock market (today|live|update)|markets? (today|live|wrap|close)|top (gainers|losers)|stocks? to (buy|watch|sell)|share price (today|live)|market (outlook|ahead)|technical (view|outlook)/i;

/** Rule-based severity. The LLM classifier may later raise it by one level. */
export function ruleSeverity(input: SeverityInput): Severity {
  const text = `${input.title} ${input.summary ?? ""}`;
  switch (input.type) {
    case "macro": {
      const move = Math.abs(input.macroMovePct ?? 0);
      const rule = input.macroRulePct ?? 5;
      if (move >= rule * 1.6) return { severity: 3, reason: `Move of ${move.toFixed(1)}% is well beyond the ${rule}% rule` };
      if (move >= rule) return { severity: 2, reason: `Move of ${move.toFixed(1)}% crossed the ${rule}% rule` };
      return { severity: 1, reason: "Small macro move" };
    }
    case "regulatory":
      if (REGULATOR_ROUTINE.test(input.title)) return { severity: 1, reason: `Routine ${input.sourceName} market operation or report` };
      if (REGULATOR_HIGH.test(text)) return { severity: 3, reason: `${input.sourceName} action on rates or market rules` };
      return { severity: 2, reason: `${input.sourceName} circular or release` };
    case "corporate_filing":
      for (const r of FILING_RULES) if (r.re.test(text)) return { severity: r.severity, reason: r.reason };
      return { severity: 1, reason: "Routine filing" };
    case "geopolitical":
    case "news":
      if (MARKET_WRAP.test(input.title)) return { severity: 1, reason: "Daily market wrap" };
      // Company news that would matter as a filing (results, orders, ratings, deals) matters as news too.
      for (const r of FILING_RULES) if (r.re.test(text)) return { severity: r.severity, reason: r.reason };
      if (NEWS_HIGH.test(text)) return { severity: 2, reason: "Conflict, sanctions or trade action" };
      return { severity: 1, reason: "General news" };
    case "manual":
      return { severity: 2, reason: "Added manually" };
  }
}

/** The classifier may raise severity by at most one level, never lower it. */
export function applyClassifierSeverity(rule: Severity, llmSeverity: number | undefined, llmReason?: string): Severity {
  if (!llmSeverity || llmSeverity <= rule.severity) return rule;
  const raised = Math.min(3, rule.severity + 1) as 1 | 2 | 3;
  return { severity: raised, reason: `${rule.reason}. Raised by classifier: ${llmReason ?? "context"}` };
}
