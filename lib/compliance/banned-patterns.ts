// Advice language that must never appear in generated text.
// Word-boundary, case-insensitive. Text inside quotation marks (quoted source titles) is not checked.

export interface BannedPattern {
  term: string;
  re: RegExp;
}

const p = (term: string, source: string): BannedPattern => ({ term, re: new RegExp(source, "i") });

export const BANNED_PATTERNS: BannedPattern[] = [
  p("buy", String.raw`\b(buy|buys|buying|bought)\b`),
  p("sell", String.raw`\b(sell|sells|selling|sold|sell-off)\b`),
  p("hold", String.raw`\bhold\b|\b(keep|continue|continuing)\s+holding\b|\bhold\s+on\s+to\b`),
  p("exit", String.raw`\b(exit|exits|exiting)\b`),
  p("accumulate", String.raw`\baccumulat(e|es|ing|ion)\b`),
  p("reduce", String.raw`\breduc(e|es|ing)\b`),
  p("trim", String.raw`\b(trim|trims|trimming)\b`),
  p("add", String.raw`\b(add|adds)\b|\badding\s+(to|more)\b`),
  p("switch", String.raw`\b(switch|switches|switching)\b`),
  p("rebalance", String.raw`\brebalanc(e|es|ing)\b`),
  p("book profit", String.raw`\bbook(ing)?\s+(profit|profits|gains)\b`),
  p("target price", String.raw`\btarget\s+price\b|\bprice\s+target\b`),
  p("stop loss", String.raw`\bstop[\s-]?loss\b`),
  p("you should", String.raw`\byou\s+(should|must|ought\s+to|may\s+want\s+to|might\s+want\s+to|need\s+to)\b`),
  p("should (advice)", String.raw`\b(investors?|clients?|one|they|we)\s+(should|must|ought\s+to)\b`),
  p("recommend", String.raw`\brecommend(s|ed|ing|ation|ations)?\b`),
  p("we suggest", String.raw`\bwe\s+(suggest|advise|believe)\b`),
  p("consider", String.raw`\bconsider(s|ing)?\b`),
  p("rating", String.raw`\b(overweight|underweight|outperform|underperform|strong\s+buy|top\s+rated)\b`),
  p("top pick", String.raw`\btop\s+picks?\b`),
  p("upside", String.raw`\b(upside|downside)\s+(of|to|potential)\b|\b\d+(\.\d+)?\s*%\s+(upside|downside)\b`),
  p("opportunity", String.raw`\b(buying|investment|entry)\s+opportunit(y|ies)\b`),
  p("good time", String.raw`\b(good|right|ideal)\s+time\s+to\b`),
];

/** Phrases neutral text may use instead; used in prompts and templates. */
export const NEUTRAL_ALTERNATIVES = [
  "kept rates unchanged",
  "the holding is worth",
  "this touches",
  "exposure is",
];
