import { requireAdmin } from "@/lib/auth/session";
import { eventOptions } from "@/lib/db/queries/manual-events";
import { ManualEventForm } from "@/components/events/manual-form";
import { PageHeading } from "@/components/page-heading";
import { flags } from "@/lib/env";

export const metadata = { title: "Admin scenario" };

export default async function AdminScenario() {
  const user = await requireAdmin();
  const data = await eventOptions(user.id, null);
  return <><PageHeading title="Create shared scenario" description="Add an event visible across workspaces." /><ManualEventForm options={data} scope="admin" ai={flags.hasLlm()} /></>;
}
