import { z } from "zod";
import { peerSymbols } from "./peer-factors";
import { dealerQuoteSource, type DealerQuoteSource } from "./quotes";

export const dealerLabels = {
  sharescart: "Sharescart",
  unlistedzone: "UnlistedZone",
  planify: "Planify",
  wwipl: "WWIPL",
} satisfies Record<DealerQuoteSource["site"], string>;

const blankAsNull = (value: unknown) => typeof value === "string" && value.trim() === "" ? null : value;
const optionalText = z.string().trim().max(200).transform((value) => value || null);
const optionalIdentifier = (pattern: RegExp, label: string) => z.preprocess(blankAsNull,
  z.string().trim().toUpperCase().regex(pattern, `Enter a valid ${label}.`).nullable(),
);
const optionalUrl = z.preprocess(blankAsNull,
  z.string().trim().max(2048).pipe(z.url({ protocol: /^https?$/, error: "Enter a valid credit rating URL." })).nullable(),
);

export const companyProfileForm = z.object({
  legalName: optionalText,
  cin: optionalIdentifier(/^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/, "CIN"),
  isin: optionalIdentifier(/^[A-Z]{2}[A-Z0-9]{9}\d$/, "ISIN"),
  sector: optionalText,
  peers: z.string().max(600).transform((value) => peerSymbols(value.split(/[\s,]+/))).pipe(
    z.array(z.string().regex(/^[A-Z0-9&-]{1,32}$/, "Enter valid NSE peer symbols.")).max(20),
  ),
  quoteSources: z.array(dealerQuoteSource),
  ratingAgency: optionalText,
  rating: optionalText,
  ratingDate: z.preprocess(blankAsNull, z.iso.date({ error: "Enter a valid credit rating date." }).nullable()),
  ratingUrl: optionalUrl,
  trackPublic: z.enum(["on"]).optional().transform((value) => value === "on"),
});

export function parseCompanyProfileForm(form: FormData) {
  const fields = Object.fromEntries(form);
  const quoteSources = Object.keys(dealerLabels).flatMap((site) => {
    const value = fields[site];
    return typeof value === "string" && !value.trim() ? [] : [{ site, url: typeof value === "string" ? value.trim() : value }];
  });
  return companyProfileForm.safeParse({ ...fields, quoteSources });
}
