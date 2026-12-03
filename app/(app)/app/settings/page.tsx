import { eq } from "drizzle-orm";
import { requireWorkspace } from "@/lib/auth/session";
import { withUser } from "@/lib/db/client";
import { clients } from "@/lib/db/schema";
import { flags, llmLabel } from "@/lib/env";
import { PageHeading } from "@/components/page-heading";
import { Input } from "@/components/ui/input";
import { SettingsForm } from "@/components/settings/settings-form";

export const metadata = { title: "Settings" };

export default async function Settings() {
  const { user, org, profile, role } = await requireWorkspace();
  const people = await withUser(user.id, (db) => db.query.clients.findMany({ where: eq(clients.orgId, org.id), orderBy: clients.name }));
  const sources = [
    ["NSE, RBI and SEBI feeds", "Enabled"], ["GDELT headlines", "Enabled"], ["AMFI daily NAVs", "Enabled"],
    ["BSE announcements", flags.bseEnabled() ? "Enabled" : "Disabled"], ["FRED", flags.hasFred() ? "Connected" : "Not connected"],
    ["AI model", flags.hasLlm() ? `Connected (${llmLabel()})` : "Templates and keyword rules"], ["Yahoo Finance", flags.unlicensedPrices() ? "Prototype prices enabled" : "Disabled"],
  ];
  return <>
    <PageHeading title="Settings" description="Profile, workspace preferences and data sources." />
    <div className="grid gap-5 xl:grid-cols-2">
      <section className="rounded-lg border bg-card p-5">
        <h2 className="mb-3 font-serif text-2xl">Profile</h2>
        <p className="mb-3 text-sm text-muted-foreground">{user.email}</p>
        <SettingsForm section="profile">
          <label className="grid gap-1 text-sm font-medium">Display name<Input name="name" defaultValue={profile?.fullName ?? ""} required maxLength={120} /></label>
        </SettingsForm>
      </section>
      <section className="rounded-lg border bg-card p-5">
        <h2 className="mb-3 font-serif text-2xl">Workspace</h2>
        {role === "owner" ? <SettingsForm section="workspace">
          <label className="grid gap-1 text-sm font-medium">Workspace name<Input name="name" defaultValue={org.name} required maxLength={120} /></label>
          {org.type !== "individual" && <label className="grid gap-1 text-sm font-medium">SEBI registration number<Input name="sebi" defaultValue={org.sebiRegNo ?? ""} maxLength={80} /></label>}
          <label className="grid gap-1 text-sm font-medium">Material exposure threshold (%)<Input name="threshold" type="number" step=".1" min="0" max="100" defaultValue={org.materialityThresholdPct} required /></label>
        </SettingsForm> : <p className="text-sm text-muted-foreground">{org.name} · {org.materialityThresholdPct}% materiality threshold</p>}
      </section>
      <section className="rounded-lg border bg-card p-5">
        <h2 className="mb-3 font-serif text-2xl">Data sources</h2>
        <dl className="divide-y">{sources.map(([label, summary]) => <div key={label} className="flex flex-wrap justify-between gap-1 py-2 text-sm">
          <dt>{label}</dt><dd className="text-muted-foreground">{summary}</dd>
        </div>)}</dl>
      </section>
      <section className="rounded-lg border bg-card p-5">
        <h2 className="mb-3 font-serif text-2xl">Client residency</h2>
        {people.length ? <div className="divide-y">{people.map((client) => <details className="py-2" key={client.id}>
          <summary className="cursor-pointer text-sm">{client.name} <span className="text-muted-foreground">· {client.residency === "resident" ? "Resident" : client.residency.toUpperCase()} ({client.countryCode})</span></summary>
          <div className="mt-3">
            <SettingsForm section="client">
              <input type="hidden" name="id" value={client.id} />
              <div className="flex flex-wrap gap-3">
                <label className="grid gap-1 text-sm font-medium">Residency<select name="residency" className="h-8 rounded-md border bg-card px-2" defaultValue={client.residency}>
                  <option value="resident">Resident</option><option value="nri">NRI</option><option value="oci">OCI</option></select></label>
                <label className="grid gap-1 text-sm font-medium">Country code<Input name="country" defaultValue={client.countryCode} required maxLength={2} className="w-28" /></label>
              </div>
            </SettingsForm>
          </div>
        </details>)}</div> : <p className="text-sm text-muted-foreground">Client profiles appear after the first import.</p>}
      </section>
    </div>
  </>;
}
