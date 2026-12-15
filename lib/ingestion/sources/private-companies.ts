import { privateCompanySearch, type CompanyName } from "@/lib/private-markets/news";
import { fetchCompanyFeed } from "./google-news";

export { privateCompanyQuery } from "@/lib/private-markets/news";

export function fetchPrivateCompanyFeed(profile: CompanyName & { orgName: string; ownerOrgId: string }, clients: readonly {
  name: string;
  id: string;
}[], since: Date) {
  const { name, query } = privateCompanySearch(profile, clients);
  return fetchCompanyFeed(query, { name }, since);
}
