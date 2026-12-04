import { requireWorkspace } from "@/lib/auth/session";
import { getClientPortfolio } from "@/lib/db/queries/client-views";
import { getGlobalMarkets, getGlobalStories } from "@/lib/db/queries/global";
import { GLOBAL_WATCH_SLUGS } from "@/lib/reference/global";
import { EmptyState, PageHeading } from "@/components/page-heading";
import { ClientPicker } from "@/components/portfolio/client-picker";
import { GlobalDesks } from "@/components/global/global-desks";
import { MarketTiles } from "@/components/global/market-tiles";

export const metadata = { title: "Global" };

export default async function GlobalPage({ searchParams }: PageProps<"/app/global">) {
  const workspace = await requireWorkspace();
  const { client } = await searchParams;
  const [tiles, desks, data] = await Promise.all([
    getGlobalMarkets(workspace),
    getGlobalStories(workspace),
    getClientPortfolio(workspace, typeof client === "string" ? client : undefined),
  ]);
  const factors = data.exposure.factors.filter((factor) => GLOBAL_WATCH_SLUGS.has(factor.slug));
  return <>
    <PageHeading title="Global" description="World markets, US rates, oil and conflict news, and how much of the portfolio each one reaches."
      aside={<ClientPicker people={data.people} selected={data.client?.id} />} />
    <section aria-labelledby="markets-title" className="mb-6 rounded-lg border bg-card p-4 sm:p-5">
      <h2 id="markets-title" className="mb-3 font-serif text-2xl">Markets</h2>
      {tiles.length ? <MarketTiles tiles={tiles} /> : <EmptyState title="No market data yet" description="The macro job loads US rates, world indices and oil every morning and evening." />}
    </section>
    <section aria-labelledby="desks-title" className="rounded-lg border bg-card p-4 sm:p-5">
      <h2 id="desks-title" className="font-serif text-2xl">News desks</h2>
      <p className="mb-4 mt-1 text-sm text-muted-foreground">Stories from the last ten days on each theme, and the share of the portfolio in holdings with a stated sensitivity to it.</p>
      <GlobalDesks desks={desks} factors={factors} clientId={data.client?.id} />
    </section>
  </>;
}
