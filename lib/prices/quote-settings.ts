import { z } from "zod";

export const quoteCurrencies = ["INR", "USD", "EUR"] as const;
export const quoteCurrency = z.enum(quoteCurrencies, { error: "Select INR, USD or EUR." });
export const quoteSymbolMaxLength = 20;
export const quoteSymbol = z.string()
  .min(1, "Enter a Yahoo symbol.")
  .max(quoteSymbolMaxLength, "Use at most 20 characters for the Yahoo symbol.")
  .regex(/^[A-Za-z0-9.=^-]+$/, "Use only letters, numbers, periods, hyphens, equals signs or carets.");

export type QuoteCurrency = z.infer<typeof quoteCurrency>;
export type QuoteSettings = { quoteSymbol: string; quoteCurrency: QuoteCurrency } | { quoteSymbol: null; quoteCurrency: null };

const configuredQuote = z.object({ quoteSymbol, quoteCurrency });

export function parseQuoteSettingsForm(form: FormData) {
  const symbol = form.get("quoteSymbol");
  if (symbol === "") return { success: true as const, data: { quoteSymbol: null, quoteCurrency: null } };
  return configuredQuote.safeParse({ quoteSymbol: symbol, quoteCurrency: form.get("quoteCurrency") });
}
