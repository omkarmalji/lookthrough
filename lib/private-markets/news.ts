import { shortCompanyName } from "@/lib/engine/company-name";

export type CompanyName = { legalName: string | null; instrumentName: string };

function privateCompanyName(profile: CompanyName) {
  const name = (profile.legalName?.trim() || profile.instrumentName)
    .replace(/["\p{Cc}]/gu, " ")
    .replace(/\s+(?:private|pvt\.?)\s*(?:limited|ltd\.?)\s*$/i, "");
  return shortCompanyName(name).replace(/\s*\(\s*\)\s*/g, " ").trim();
}

const fold = (value: string) => value.normalize("NFKC").toLowerCase();
const tokens = (value: string) => fold(value).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

export function privateCompanyQuery(profile: CompanyName, clientNames: readonly string[]) {
  const name = privateCompanyName(profile);
  if (!tokens(name).length) throw new Error("Private news requires a public company name.");

  const query = `"${name}" when:1d`;
  const normalized = fold(query);
  if (clientNames.some((client) => tokens(client).some((token) => token.length >= 3 && normalized.includes(token)))) {
    throw new Error("Private news query blocked by the privacy check.");
  }
  return query;
}

export function privateCompanySearch(
  profile: CompanyName & { orgName: string; ownerOrgId: string },
  clients: readonly { name: string; id: string }[],
) {
  const query = privateCompanyQuery(profile, clients.map(({ name }) => name));
  const name = privateCompanyName(profile);
  const orgName = tokens(profile.orgName).join(" ");
  if ((orgName && ` ${tokens(name).join(" ")} `.includes(` ${orgName} `)) ||
      [profile.ownerOrgId, ...clients.map(({ id }) => id)].some((id) => fold(query).includes(fold(id)))) {
    throw new Error("Private news query blocked by the privacy check.");
  }
  return { name, query };
}

const IPO_STEP = /\b(?:drhp|draft red herring prospectus|ipo|initial public offering|listing|prospectus)\b/i;
const RATING_ACTION = /\b(?:upgrad(?:e[ds]?|ing)|downgrad(?:e[ds]?|ing)|reaffirm(?:s|ed|ing|ation)?)\b/i;
const RATING_AGENCY = /(?<![\p{L}\p{M}\p{N}])(?:crisil|icra|care|india ratings|acuit[eé]|infomerics|brickwork)(?![\p{L}\p{M}\p{N}])/iu;

export function classifyPrivateHeadline(title: string) {
  if (IPO_STEP.test(title)) return { severity: 2, severityReason: "IPO or listing development" };
  if (RATING_ACTION.test(title) && RATING_AGENCY.test(title)) {
    return { severity: 2, severityReason: "Credit rating action" };
  }
  return { severity: 1, severityReason: "Company news" };
}
