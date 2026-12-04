import { requireWorkspace } from "@/lib/auth/session";
import { getClientPortfolio } from "@/lib/db/queries/client-views";
import { PageHeading } from "@/components/page-heading";
import { ClientPicker } from "@/components/portfolio/client-picker";
import { Exposure } from "@/components/portfolio/exposure";

export const metadata = { title: "Exposure" };

export default async function ExposurePage({ searchParams }: PageProps<"/app/exposure">) {
  const workspace = await requireWorkspace();
  const { client } = await searchParams;
  const data = await getClientPortfolio(workspace, typeof client === "string" ? client : undefined);
  return <>
    <PageHeading title="Exposure" description="The companies, sectors and factors behind your holdings." aside={<ClientPicker people={data.people} selected={data.client?.id} />} />
    <Exposure summary={data.exposure} estimated={data.estimated} />
  </>;
}
