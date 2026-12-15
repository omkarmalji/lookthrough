import { saveCompanyProfile } from "@/app/(app)/app/private-markets/actions";
import { Input } from "@/components/ui/input";
import type { PrivateHoldingDetail } from "@/lib/db/queries/private-market-views";
import { dealerLabels } from "@/lib/private-markets/profile-form";
import { ProfileSaveForm } from "./profile-save-form";

export function CompanyProfileForm({ instrument, profile }: Pick<PrivateHoldingDetail, "instrument" | "profile">) {
  return <ProfileSaveForm saveAction={saveCompanyProfile.bind(null, instrument.id)}>
    <div className="grid gap-3 sm:grid-cols-2">
      <ProfileField label="Public legal name" name="legalName" value={profile?.legalName ?? instrument.name} />
      <ProfileField label="Sector" name="sector" value={profile?.sector ?? instrument.sector} />
      <ProfileField label="CIN" name="cin" value={profile?.cin} maxLength={21} />
      <ProfileField label="ISIN" name="isin" value={profile?.isin ?? instrument.isin} maxLength={12} />
      <div className="sm:col-span-2">
        <ProfileField label="Listed peers (NSE symbols, separated by commas)" name="peers" value={profile?.peers.join(", ")} maxLength={600} />
      </div>
    </div>
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Public dealer page URLs</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.entries(dealerLabels).map(([site, label]) => <ProfileField key={site} label={label} name={site} type="url"
          value={profile?.quoteSources.find((source) => source.site === site)?.url} maxLength={2048} />)}
      </div>
    </fieldset>
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Credit rating</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <ProfileField label="Agency" name="ratingAgency" value={profile?.ratingAgency} />
        <ProfileField label="Rating and outlook" name="rating" value={profile?.rating} />
        <ProfileField label="Rating date" name="ratingDate" type="date" value={profile?.ratingDate} />
        <ProfileField label="Agency source URL" name="ratingUrl" type="url" value={profile?.ratingUrl} maxLength={2048} />
      </div>
    </fieldset>
    <div>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" name="trackPublic" defaultChecked={profile?.trackPublic} className="size-4 accent-brand" aria-describedby="tracking-help" />
        Track public news and dealer quotes
      </label>
      <p id="tracking-help" className="mt-1 text-xs text-muted-foreground">Tracking uses the public company name and the dealer pages above.</p>
    </div>
  </ProfileSaveForm>;
}

function ProfileField({ label, name, value, type = "text", maxLength = 200 }: {
  label: string; name: string; value?: string | null; type?: string; maxLength?: number;
}) {
  return <label className="grid gap-1 text-sm text-muted-foreground">
    {label}<Input name={name} type={type} defaultValue={value ?? ""} maxLength={maxLength} />
  </label>;
}
