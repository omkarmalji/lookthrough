/** "HDFC Bank Limited" -> "HDFC Bank": the name people write in headlines. */
export function shortCompanyName(name: string) {
  return name.replace(/\s*\((india|i)\)\s*/gi, " ").replace(/[.,]/g, " ")
    .replace(/\s+(limited|ltd|corporation|corpn|company|co|enterprises?|industries)\s*$/i, "")
    .replace(/\s+(limited|ltd)\s*$/i, "").replace(/\s+/g, " ").trim();
}
