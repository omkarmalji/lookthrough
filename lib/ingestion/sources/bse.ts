import { z } from "zod";
import { flags } from "@/lib/env";
import { istDateString } from "@/lib/format/dates";
import { fetchSource, normalizeItem, type RawItem, type Source } from "../normalize";

const payload = z.object({ Table: z.array(z.object({
  NEWSSUB: z.string(),
  NEWS_DT: z.string(),
  SLONGNAME: z.string().nullish(),
  ATTACHMENTNAME: z.string().nullish(),
  SCRIP_CD: z.coerce.string().optional(),
})) });

let cached: { expires: number; value: Promise<RawItem[]> } | undefined;

export const bse: Source = {
  id: "bse", enabled: flags.bseEnabled, normalize: normalizeItem,
  async fetch(since) {
    if (cached && Date.now() < cached.expires) return (await cached.value).filter((row) => row.publishedAt >= since);
    const url = new URL("https://api.bseindia.com/BseIndiaAPI/api/AnnSubCategoryGetData/w");
    url.search = new URLSearchParams({
      pageno: "1", strCat: "-1", strPrevDate: istDateString(since).replaceAll("-", ""),
      strScrip: "", strSearch: "P", strToDate: istDateString().replaceAll("-", ""), strType: "C", subcategory: "-1",
    }).toString();
    const value = fetchSource(url, "BSE", {
      "User-Agent": "Mozilla/5.0 Lookthrough prototype",
      Referer: "https://www.bseindia.com/", Origin: "https://www.bseindia.com",
    }).then(async (response) => payload.parse(await response.json()).Table.flatMap((item) => {
      const text = item.NEWS_DT.replace(" ", "T");
      const publishedAt = new Date(/[Z+-]\d{0,2}:?\d{0,2}$/.test(text.slice(10)) ? text : `${text}+05:30`);
      if (!Number.isFinite(publishedAt.valueOf()) || publishedAt < since) return [];
      return [{
        title: item.SLONGNAME ? `${item.SLONGNAME}: ${item.NEWSSUB}` : item.NEWSSUB,
        url: item.ATTACHMENTNAME ? `https://www.bseindia.com/xml-data/corpfiling/AttachLive/${encodeURIComponent(item.ATTACHMENTNAME)}` : "https://www.bseindia.com/corporates/ann.html",
        bseCode: item.SCRIP_CD, sourceName: "BSE", type: "corporate_filing" as const, publishedAt,
      }];
    }));
    cached = { expires: Date.now() + 15 * 60_000, value };
    return value;
  },
};
