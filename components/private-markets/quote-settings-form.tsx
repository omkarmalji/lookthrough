import { saveQuoteSettings } from "@/app/(app)/app/private-markets/actions";
import { Input } from "@/components/ui/input";
import type { instruments } from "@/lib/db/schema";
import { quoteCurrencies, quoteSymbolMaxLength } from "@/lib/prices/quote-settings";
import { ProfileSaveForm } from "./profile-save-form";

export function QuoteSettingsForm({ instrument }: { instrument: Pick<typeof instruments.$inferSelect, "id" | "quoteSymbol" | "quoteCurrency"> }) {
  return <ProfileSaveForm saveAction={saveQuoteSettings.bind(null, instrument.id)} saveLabel="Save quote settings"
    errorMessage="The quote settings could not be saved. Try again.">
    <div className="grid max-w-lg gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-sm text-muted-foreground">
        Yahoo symbol
        <Input key={instrument.quoteSymbol} name="quoteSymbol" defaultValue={instrument.quoteSymbol ?? ""}
          maxLength={quoteSymbolMaxLength} placeholder="EMBASSY.NS" aria-describedby="quote-settings-help" />
      </label>
      <label className="grid gap-1 text-sm text-muted-foreground">
        Quote currency
        <select key={instrument.quoteCurrency} name="quoteCurrency" defaultValue={instrument.quoteCurrency ?? ""}
          className="h-9 rounded-lg border border-input bg-card px-2 text-sm text-foreground">
          <option value="">Select currency</option>
          {quoteCurrencies.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
        </select>
      </label>
    </div>
    <p id="quote-settings-help" className="text-xs text-muted-foreground">A blank symbol clears both quote settings.</p>
  </ProfileSaveForm>;
}
