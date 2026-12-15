import { Badge } from "@/components/ui/badge";
import { stripDashes } from "@/lib/compliance/guard";
import type { PrivateMark } from "@/lib/engine/private-mark";
import { formatDate } from "@/lib/format/dates";
import { formatNumber } from "@/lib/format/money";

export const pricePerShare = (price: number | null) => price === null ? "Unavailable" : `₹${formatNumber(price)}`;

export function IpoStatus({ status }: { status: "private" | "drhp_filed" | "listed" | undefined }) {
  return <Badge variant={status === "drhp_filed" ? "secondary" : "outline"}>
    {status === "drhp_filed" ? "DRHP filed" : status === "listed" ? "Listed" : "Private"}
  </Badge>;
}

export function creditRating(agency: string | null | undefined, rating: string | null | undefined) {
  return rating ? stripDashes([agency, rating].filter(Boolean).join(" ")) : null;
}

export function DealerRange({ mark }: { mark: PrivateMark }) {
  if (mark.low === null || mark.high === null) return <>Unavailable</>;
  const sources = `${mark.sources} ${mark.sources === 1 ? "source" : "sources"}`;
  return <><span className="num">{pricePerShare(mark.low)}{mark.high !== mark.low && ` to ${pricePerShare(mark.high)}`}</span><span className="text-muted-foreground"> · {sources}</span></>;
}

export function MarkFreshness({ mark, now }: { mark: PrivateMark; now: Date }) {
  if (!mark.asOf) return <>No usable dealer quotes</>;
  const minutes = Math.max(0, Math.floor((now.valueOf() - new Date(mark.asOf).valueOf()) / 60_000));
  const label = minutes < 1 ? "Updated just now" : minutes < 60 ? `Updated ${minutes} min ago` : `Updated ${formatDate(mark.asOf)}`;
  return <time dateTime={mark.asOf}>{label}{mark.basis === "stale" && " · Stale"}</time>;
}

export function markBasis(mark: PrivateMark) {
  if (mark.mark === null) return "An estimate is available once there is a dealer observation that passes the price checks.";
  if (mark.basis === "stale") return "The estimate uses the last dealer indication, which is more than 30 days old.";
  if (mark.basis === "dealer_with_peer_drift") return "The estimate adjusts dealer indications by the equal-weight peer basket move, capped at 20% in either direction.";
  if ((mark.staleDays ?? 0) > 7) return "The estimate uses the latest dealer indication because the last seven days have no usable quotes.";
  return "The estimate is the median of dealer indications from the last seven days after price checks.";
}

export function MarketSourceLink({ url, children }: { url: string | null | undefined; children: React.ReactNode }) {
  if (!url || !/^https?:\/\//i.test(url)) return <>{children}</>;
  return <a href={url} target="_blank" rel="noreferrer" className="text-brand hover:underline">{children}</a>;
}
