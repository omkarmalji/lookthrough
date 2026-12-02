import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return <div aria-busy="true" aria-label="Loading workspace" className="space-y-5">
    <Skeleton className="h-4 w-36" />
    <Skeleton className="h-12 max-w-xl" />
    <div className="grid gap-4 md:grid-cols-2">{[1, 2, 3, 4].map((key) => <Skeleton key={key} className="h-52 rounded-lg" />)}</div>
  </div>;
}
