import { requireWorkspace } from "@/lib/auth/session";
import { getClientPortfolio } from "@/lib/db/queries/client-views";
import { PageHeading } from "@/components/page-heading";
import { ClientPicker } from "@/components/portfolio/client-picker";
import { Holdings } from "@/components/portfolio/holdings";

export const metadata = { title: "Portfolio" };

export default async function PortfolioPage({ searchParams }: PageProps<"/app/portfolio">) {
  const workspace = await requireWorkspace();
  const { client } = await searchParams;
  const data = await getClientPortfolio(workspace, typeof client === "string" ? client : undefined);
  return <>
    <PageHeading title="Portfolio" description="Holdings, valuation and asset allocation." aside={<ClientPicker people={data.people} selected={data.client?.id} />} />
    <Holdings data={data} />
  </>;
}
