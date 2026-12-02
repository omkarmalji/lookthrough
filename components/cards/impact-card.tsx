import Link from "next/link";
import { ArrowRight, Bookmark, Check, FileText } from "lucide-react";
import { DISCLAIMER } from "@/lib/compliance/disclaimer";
import type { ImpactCardBody } from "@/lib/llm/schemas";
import type { EngineEvent } from "@/lib/engine/types";
import { eventLabels, eventRules, severityLabel } from "@/lib/events/labels";
import { formatInr, formatInrShort, formatPct } from "@/lib/format/money";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { ExposureBar } from "./exposure-bar";
import { CopyButton } from "./copy-button";
import { SourceChip } from "./source-chip";

type CardAction = (form: FormData) => Promise<void>;

export function ImpactCard({ id, eventId, eventType, severity, body, pinned, seen, update, compact, clientId }: {
  id: string; eventId: string; eventType: EngineEvent["type"]; severity: number; body: ImpactCardBody;
  pinned?: boolean; seen?: boolean; update?: CardAction; compact?: boolean; clientId?: string;
}) {
  const firm = body.affected_clients !== undefined;
  const url = `/app/events/${eventId}${clientId ? `?client=${clientId}` : ""}`;
  return <article className={cn("flex min-w-0 flex-col rounded-lg border border-l-[3px] bg-card p-4 sm:p-5", eventRules[eventType])}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs font-medium text-muted-foreground">{eventLabels[eventType]} <span aria-hidden>·</span> {severityLabel[severity]} severity</p>
      {update && <form action={update} className="no-print flex items-center gap-1">
        <input type="hidden" name="id" value={id} />
        <Button variant="ghost" size="icon-sm" name="action" value={pinned ? "unpin" : "pin"} aria-label={pinned ? "Unpin impact card" : "Pin impact card"} title={pinned ? "Unpin" : "Pin"}>
          <Bookmark className={pinned ? "fill-brand text-brand" : ""} aria-hidden />
        </Button>
        <Button variant="ghost" size="icon-sm" name="action" value={seen ? "unsee" : "see"} aria-label={seen ? "Mark card unseen" : "Mark card seen"} title={seen ? "Mark unseen" : "Mark seen"}>
          <Check className={seen ? "text-brand" : ""} aria-hidden />
        </Button>
      </form>}
    </div>
    <h2 className={cn("mt-3 font-serif leading-snug tracking-tight", compact ? "text-xl" : "text-2xl")}><Link href={url} className="hover:text-brand">{body.headline}</Link></h2>
    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body.what_happened}</p>
    <div className="mt-4 border-t pt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{firm ? `${body.affected_clients} of ${body.total_clients} clients touched` : "Portfolio exposure"}</span>
        <span className="num text-sm font-semibold" title={formatInr(body.total_exposure_inr)}>{formatInrShort(body.total_exposure_inr)} <span className="ml-1 font-normal text-muted-foreground">{formatPct(body.total_exposure_pct)}</span></span>
      </div>
      <ExposureBar value={body.total_exposure_pct} className="mt-2" />
    </div>
    {!compact && <p className="mt-3 text-sm leading-relaxed">{body.why_it_touches_you}</p>}
    <div className="mt-auto pt-4">
      <div className="flex flex-wrap items-center gap-2">
        {body.sources.map((source, i) => <SourceChip key={i} name={source.name} url={source.url} publishedAt={source.published_at} />)}
        {!compact && <div className="no-print ms-auto flex flex-wrap gap-1">
          <CopyButton text={`${body.headline}\n\n${body.what_happened}\n\n${body.why_it_touches_you}\n\n${DISCLAIMER}`} />
          {firm && <Link href={`/app/notes?event=${eventId}`} className={buttonVariants({ variant: "ghost", size: "sm" })}><FileText aria-hidden /> Draft client note</Link>}
          <Link href={firm ? `${url}#affected-clients` : url} className={buttonVariants({ variant: "ghost", size: "sm" })}>{firm ? "See clients" : "Open"} <ArrowRight aria-hidden /></Link>
        </div>}
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">{body.disclaimer}</p>
    </div>
  </article>;
}
