import { ArrowUpRight } from "lucide-react";
import { formatDate } from "@/lib/format/dates";
import { stripDashes } from "@/lib/compliance/guard";

export function externalUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

export function SourceChip({ name, url, publishedAt }: { name: string; url: string | null; publishedAt: string }) {
  const link = externalUrl(url);
  const content = <>{stripDashes(name)} <span aria-hidden>·</span> {formatDate(publishedAt)}</>;
  const style = "inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground";
  return link
    ? <a href={link} target="_blank" rel="noreferrer" className={`${style} hover:text-foreground`}>{content}<ArrowUpRight className="size-3" aria-hidden /></a>
    : <span className={style}>{content}</span>;
}
