export const TAG_PROMPT_VERSION = "tag-v1";

export function tagSystemPrompt(factorList: { slug: string; name: string; description: string }[]): string {
  return `You tag Indian listed companies with the macro and sector factors their business is sensitive to.
For each relevant factor give the direction of sensitivity (positive means the company tends to gain when the factor rises, negative means it tends to lose, mixed when it depends), strength 1 to 3, a one-sentence factual rationale about the business, and your confidence 0 to 1.
Return at most 5 factors, only from this list:
${factorList.map((f) => `${f.slug}: ${f.name}. ${f.description}`).join("\n")}`;
}

export function tagUserPrompt(c: { name: string; sector: string | null; industry: string | null }): string {
  return `Company: ${c.name}. Sector: ${c.sector ?? "unknown"}. Industry: ${c.industry ?? "unknown"}.`;
}
