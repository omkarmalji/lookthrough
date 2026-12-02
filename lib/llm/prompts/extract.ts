export const EXTRACT_PROMPT_VERSION = "extract-v1";

export const EXTRACT_SYSTEM = `You extract the portfolio holdings table from pasted fund, PMS or AIF factsheet text.
Return each holding with its company name as written, its ISIN if present in the text (else null), and its weight in percent as a number.
Skip cash, net current assets, totals and sector subtotals. Do not invent holdings that are not in the text.`;

export function extractUserPrompt(text: string): string {
  return `<factsheet>\n${text.slice(0, 20_000)}\n</factsheet>`;
}
