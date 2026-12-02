import { Button } from "@/components/ui/button";
import type { ClientPortfolio } from "@/lib/db/queries/client-views";

export function ClientPicker({ people, selected }: { people: ClientPortfolio["people"]; selected?: string }) {
  if (people.length < 2) return null;
  return <form className="flex items-end gap-2">
    <label className="grid gap-1 text-xs font-medium">Client
      <select name="client" defaultValue={selected} className="h-9 max-w-full rounded-lg border border-input bg-card px-2 text-sm">
        {people.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
      </select>
    </label>
    <Button type="submit" variant="outline" className="h-9">View</Button>
  </form>;
}
