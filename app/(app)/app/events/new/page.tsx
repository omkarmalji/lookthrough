import { requireFirm } from "@/lib/auth/session";
import { eventOptions } from "@/lib/db/queries/manual-events";
import { ManualEventForm } from "@/components/events/manual-form";
import { PageHeading } from "@/components/page-heading";
import { flags } from "@/lib/env";

export const metadata = { title: "Create scenario" };

export default async function NewScenario() {
  const { user, org } = await requireFirm();
  const data = await eventOptions(user.id, org.id);
  return <><PageHeading title="Create scenario" description="See how an event would touch holdings in this firm." /><ManualEventForm options={data} scope="firm" ai={flags.hasLlm()} /></>;
}
