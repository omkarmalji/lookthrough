import { expect, it } from "vitest";
import { parseQuoteSettingsForm, quoteSymbol } from "@/lib/prices/quote-settings";

it.each(["EMBASSY.NS", "NSE.BO", "TSM", "MC.PA", "BRK-B", "EURUSD=X", "^GSPC", "a".repeat(20)])(
  "accepts Yahoo symbol %s", (symbol) => expect(quoteSymbol.safeParse(symbol).success).toBe(true),
);

it.each(["", "a".repeat(21), "SY MB", "MC/PA", "TSM?", "TSM_", "₹", "TSM\n"])(
  "rejects invalid Yahoo symbol %j", (symbol) => expect(quoteSymbol.safeParse(symbol).success).toBe(false),
);

it("requires a supported currency for a configured quote and clears both fields with a blank symbol", () => {
  const form = new FormData();
  form.set("quoteSymbol", "MC.PA");
  form.set("quoteCurrency", "GBP");
  expect(parseQuoteSettingsForm(form).success).toBe(false);
  form.set("quoteCurrency", "EUR");
  expect(parseQuoteSettingsForm(form)).toMatchObject({ success: true, data: { quoteSymbol: "MC.PA", quoteCurrency: "EUR" } });
  form.set("quoteSymbol", "");
  expect(parseQuoteSettingsForm(form)).toMatchObject({ success: true, data: { quoteSymbol: null, quoteCurrency: null } });
  form.delete("quoteSymbol");
  expect(parseQuoteSettingsForm(form).success).toBe(false);
});
