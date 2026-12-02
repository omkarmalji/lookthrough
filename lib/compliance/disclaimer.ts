export const DISCLAIMER =
  "Information only, not investment advice. Lookthrough is not a SEBI-registered investment adviser or research analyst.";

export const ESTIMATE_LABEL = "Estimate only. Confirm with your CA.";

export function firmFooter(firmName: string | null | undefined, sebiRegNo: string | null | undefined): string {
  const parts = [firmName, sebiRegNo ? `SEBI Reg. No. ${sebiRegNo}` : null].filter(Boolean);
  return parts.join(" · ");
}
