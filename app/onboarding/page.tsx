import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getWorkspace } from "@/lib/auth/session";
import { flags } from "@/lib/env";
import { signOut } from "@/app/(auth)/login/actions";
import { startWorkspace } from "./actions";

export const metadata = { title: "Set up workspace" };

export default async function Onboarding({ searchParams }: PageProps<"/onboarding">) {
  const { member, user } = await getWorkspace();
  if (member) redirect("/app");
  const { error } = await searchParams;
  return (
    <main className="mx-auto max-w-xl px-6 py-14">
      <p className="mb-7 font-semibold text-brand">Lookthrough</p>
      <h1 className="font-serif text-5xl tracking-tight">Set up your workspace</h1>
      <p className="mt-3 text-sm text-muted-foreground">Signed in as {user.email}.</p>
      {error && <p className="mt-4 text-sm text-negative" role="alert">Choose a workspace type and enter a firm name for PMS or RIA.</p>}
      <form action={startWorkspace} className="mt-8 grid gap-5 rounded-lg border bg-card p-6 sm:p-8">
        <fieldset className="grid gap-3">
          <legend className="mb-3 text-sm font-medium">Workspace type</legend>
          <label className="flex items-center gap-3 text-sm"><input className="accent-primary" type="radio" name="type" value="individual" defaultChecked /> Investor</label>
          <label className="flex items-center gap-3 text-sm"><input className="accent-primary" type="radio" name="type" value="pms" /> PMS firm</label>
          <label className="flex items-center gap-3 text-sm"><input className="accent-primary" type="radio" name="type" value="ria" /> RIA firm</label>
        </fieldset>
        <label className="grid gap-2 text-sm font-medium">Firm name <Input name="name" maxLength={120} /></label>
        <label className="grid gap-2 text-sm font-medium">SEBI registration number (optional) <Input name="sebiRegNo" maxLength={80} /></label>
        <div className="flex flex-wrap gap-2">
          <Button name="start" value="import">Continue to import</Button>
          {flags.demoMode() && <Button variant="outline" name="start" value="demo">Start with demo data</Button>}
        </div>
      </form>
      <form action={signOut} className="mt-4"><Button variant="ghost">Sign out</Button></form>
    </main>
  );
}
