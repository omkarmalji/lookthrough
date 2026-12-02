import { BANNED_PATTERNS } from "./banned-patterns";

export interface GuardResult {
  passed: boolean;
  blockedTerms: string[];
}

const QUOTED = /"[^"]*"|“[^”]*”|‘[^’]*’/g;
const DASHES = /[–—]/g;

/** Remove text inside quotation marks: quoted source titles may report what others did. */
export function stripQuoted(text: string): string {
  return text.replace(QUOTED, " ");
}

/** Replace em and en dashes, which never appear in our copy. */
export function stripDashes(text: string): string {
  return text.replace(/\s*[—]\s*/g, ", ").replace(/[–]/g, "-");
}

export function check(text: string): GuardResult {
  const scan = stripQuoted(text);
  const blockedTerms = BANNED_PATTERNS.filter((p) => p.re.test(scan)).map((p) => p.term);
  if (DASHES.test(text)) blockedTerms.push("dash");
  DASHES.lastIndex = 0;
  return { passed: blockedTerms.length === 0, blockedTerms };
}

/** Check several narrative fields at once. */
export function checkFields(fields: Record<string, string>): GuardResult {
  const blocked = new Set<string>();
  for (const v of Object.values(fields)) for (const t of check(v).blockedTerms) blocked.add(t);
  return { passed: blocked.size === 0, blockedTerms: [...blocked] };
}

export const guard = { check, checkFields };
