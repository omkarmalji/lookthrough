import { requireAdmin } from "@/lib/auth/session";
import Link from "next/link";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireAdmin();
  return <div className="min-h-dvh">
    <header className="border-b bg-card"><nav aria-label="Administration" className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-4 text-sm sm:px-7">
      <Link className="mr-2 font-semibold text-brand" href="/admin">Lookthrough Admin</Link>
      <Link className="hover:text-brand" href="/admin/jobs">Jobs</Link>
      <Link className="hover:text-brand" href="/admin/tags">Tags</Link>
      <Link className="hover:text-brand" href="/admin/factors">Factors</Link>
      <Link className="hover:text-brand" href="/admin/instruments">Instruments</Link>
      <Link className="hover:text-brand" href="/admin/unlisted">Unlisted quotes</Link>
      <Link className="hover:text-brand" href="/admin/audit">Audit</Link>
      <Link className="hover:text-brand" href="/admin/events/new">Create scenario</Link>
      <Link className="ml-auto text-brand hover:underline" href="/app">Back to workspace</Link>
    </nav></header>
    <main className="mx-auto max-w-6xl px-4 py-7 sm:px-7">{children}</main>
  </div>;
}
