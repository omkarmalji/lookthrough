import { requireWorkspace } from "@/lib/auth/session";

export const metadata = { title: "Today" };

export default async function Today() {
  const { org } = await requireWorkspace();
  return <main className="mx-auto max-w-5xl p-8"><h1 className="font-serif text-5xl">Today</h1><p className="mt-3 text-muted-foreground">{org.name}</p></main>;
}
