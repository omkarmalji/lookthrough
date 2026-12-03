import Link from "next/link";
import { EmptyState } from "@/components/page-heading";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return <><h1 className="mb-5 font-serif text-4xl">Page unavailable</h1>
    <EmptyState title="This item is unavailable" description="It may have been removed or belong to another workspace."
      action={<Link href="/app" className={buttonVariants()}>Back to Today</Link>} />
  </>;
}
