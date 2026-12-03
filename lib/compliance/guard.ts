import { BANNED_PATTERNS } from "./banned-patterns";

export interface GuardResult {
  passed: boolean;
  blockedTerms: string[];
}

const QUOTED = /"[^"]*"|“[^”]*”|‘[^’]*’/g;
const DASHES = /[\u2013\u2014]/;

/** Remove text inside quotation marks: quoted source titles may report what others did. */
export function stripQuoted(text: string, sourceTitles: readonly string[] = []): string {
  return text.replace(QUOTED, (quote) => {
    const title = quote.slice(1, -1);
    if (!sourceTitles.includes(title)) return quote;
    const withoutReportedTransactions = title.replace(/\b(bought|sold)\b/gi, " ");
    return BANNED_PATTERNS.some((pattern) => pattern.re.test(withoutReportedTransactions)) ? quote : " ";
  });
}

/** Replace em and en dashes, which never appear in our copy. */
export function stripDashes(text: string): string {
  return text.replace(/[^\S\r\n]*\u2014[^\S\r\n]*/g, ", ").replace(/\u2013/g, "-");
}

export function check(text: string, sourceTitles?: readonly string[]): GuardResult {
  const scan = stripQuoted(text, sourceTitles);
  const blockedTerms = BANNED_PATTERNS.filter((p) => p.re.test(scan)).map((p) => p.term);
  if (DASHES.test(text)) blockedTerms.push("dash");
  return { passed: blockedTerms.length === 0, blockedTerms };
}

/** Check several narrative fields at once. */
export function checkFields(fields: Record<string, string>, sourceTitles?: readonly string[]): GuardResult {
  const blocked = new Set<string>();
  for (const v of Object.values(fields)) for (const t of check(v, sourceTitles).blockedTerms) blocked.add(t);
  return { passed: blocked.size === 0, blockedTerms: [...blocked] };
}

export const guard = { check, checkFields };
