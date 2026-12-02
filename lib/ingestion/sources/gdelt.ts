import { z } from "zod";
import { fetchSource, normalizeItem, type Source } from "../normalize";

const queries = [
  "tariffs", '"federal reserve"', "OPEC", '"middle east"', '"russia sanctions"',
  '"china supply chain"', "monsoon", '"union budget"', '"H-1B"', "USFDA",
];
const format = z.object({ articles: z.array(z.object({
  url: z.string(), title: z.string(), seendate: z.string(), domain: z.string(), snippet: z.string().optional(),
})).optional() });

export const gdelt: Source = {
  id: "gdelt", enabled: () => true, normalize: normalizeItem,
  async fetch(since) {
    const url = new URL("https://api.gdeltproject.org/api/v2/doc/doc");
    url.search = new URLSearchParams({
      query: `india (${queries.join(" OR ")}) sourcelang:english`,
      mode: "ArtList", format: "json", sort: "DateDesc", maxrecords: "40",
      timespan: "24h",
    }).toString();
    const response = await fetchSource(url, "GDELT");
    const records = format.parse(await response.json()).articles ?? [];
    return records.flatMap((item) => {
      const stamp = item.seendate.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, "$1-$2-$3T$4:$5:$6Z");
      const publishedAt = new Date(stamp);
      if (!Number.isFinite(publishedAt.valueOf()) || publishedAt < since) return [];
      return [{
        title: item.title, url: item.url, sourceName: item.domain, summary: item.snippet,
        publishedAt, type: "news",
      }];
    });
  },
};
