export const CLASSIFY_PROMPT_VERSION = "classify-v1";

export function classifySystemPrompt(factorList: { slug: string; name: string; description: string }[]): string {
  return `You classify news, regulatory releases, macro data moves and company filings for an Indian equities exposure tool.
Return:
- severity: 1 (routine), 2 (notable), 3 (major) for Indian listed equity holders.
- factors: which of the listed factor slugs this event moves, the direction the factor itself moves (up, down, uncertain) and magnitude 1 to 3. Use only slugs from the list. Empty if none.
- entities: Indian listed companies the event is about, with ISIN or NSE symbol when you are confident, else null.
- is_india_relevant: false only if the event has no plausible link to Indian listed companies, Indian macro or Indian investors.
- reason: one short factual sentence.
Factors:
${factorList.map((f) => `${f.slug}: ${f.name}. ${f.description}`).join("\n")}`;
}

export function classifyUserPrompt(e: { title: string; summary: string | null; sourceName: string; type: string }): string {
  return `<event>
Type: ${e.type}
Source: ${e.sourceName}
Title: ${e.title}
Summary: ${e.summary ?? "(none)"}
</event>`;
}
