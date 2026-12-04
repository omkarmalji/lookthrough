import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ExposureBar } from "@/components/cards/exposure-bar";
import type { GlobalStory } from "@/lib/db/queries/global";
import type { FactorExposure } from "@/lib/engine/exposure";
import { stripDashes } from "@/lib/compliance/guard";
import { formatDate } from "@/lib/format/dates";
import { formatInr, formatInrShort, formatPct } from "@/lib/format/money";

type Desk = { key: string; label: string; slugs: string[]; stories: GlobalStory[]; factorNames: { slug: string; name: string }[] };
const SHOWN = 12;

function Reach({ factors, clientId }: { factors: FactorExposure[]; clientId?: string }) {
  if (!factors.length) return <p className="text-sm text-muted-foreground">No holdings carry a stated sensitivity to these factors yet.</p>;
  return <ul className="grid gap-x-8 sm:grid-cols-2">
    {factors.map((factor) => <li key={factor.factorId} className="border-b py-2 text-sm">
      <div className="flex items-baseline justify-between gap-2">
        <Link href={`/app/exposure${clientId ? `?client=${clientId}` : ""}#factors`} className="hover:underline">{stripDashes(factor.name)}</Link>
        <span className="num whitespace-nowrap" title={formatInr(factor.totalInr)}>{formatInrShort(factor.totalInr)} · {formatPct(factor.totalPct)}</span>
      </div>
      <ExposureBar className="mt-1.5" value={factor.totalPct} />
      <p className="mt-1 text-xs text-muted-foreground">Positive {formatPct(factor.positivePct)} · Negative {formatPct(factor.negativePct)} · Mixed {formatPct(factor.mixedPct)}
        {factor.companies[0] && <> · Largest: {stripDashes(factor.companies[0].name)}</>}</p>
    </li>)}
  </ul>;
}

/** One tab per desk: how much of the portfolio the desk's factors reach, then the latest stories. */
export function GlobalDesks({ desks, factors, clientId }: { desks: Desk[]; factors: FactorExposure[]; clientId?: string }) {
  return <Tabs defaultValue={desks[0]?.key} className="gap-4">
    <TabsList className="h-auto flex-wrap justify-start">
      {desks.map((desk) => <TabsTrigger key={desk.key} value={desk.key} className="flex-none">
        {desk.label} <span className="num ml-1 text-xs text-muted-foreground">{desk.stories.length}</span>
      </TabsTrigger>)}
    </TabsList>
    {desks.map((desk) => <TabsContent key={desk.key} value={desk.key} className="grid gap-5">
      <div>
        <h3 className="mb-1 text-sm font-medium">Portfolio reach</h3>
        <Reach factors={factors.filter((factor) => desk.slugs.includes(factor.slug))} clientId={clientId} />
      </div>
      <div>
        <div className="mb-1 flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-medium">Latest stories</h3>
          <span className="flex flex-wrap gap-x-3 text-xs">{desk.factorNames.map((factor) => <Link key={factor.slug} href={`/app/events?scope=all&factor=${factor.slug}`} className="text-brand hover:underline">{factor.name} in Events</Link>)}</span>
        </div>
        {desk.stories.length ? <ul className="divide-y">
          {desk.stories.slice(0, SHOWN).map((story) => <li key={story.id}>
            <Link href={`/app/events/${story.id}`} className="flex items-start justify-between gap-3 py-2.5 hover:bg-accent sm:px-1">
              <span className="min-w-0">
                <span className="block text-xs text-muted-foreground">{formatDate(story.publishedAt)} · {stripDashes(story.sourceName)}{story.severity >= 3 && " · High"}</span>
                <span className="mt-0.5 block text-sm">{stripDashes(story.title)}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2 pt-1 text-xs text-muted-foreground">
                {story.touches && <span className="hidden rounded bg-brand-soft px-1.5 py-0.5 text-brand sm:inline">Portfolio match</span>}
                <ArrowUpRight className="size-4" aria-hidden />
              </span>
            </Link>
          </li>)}
        </ul> : <p className="text-sm text-muted-foreground">No stories in the last ten days.</p>}
      </div>
    </TabsContent>)}
  </Tabs>;
}
