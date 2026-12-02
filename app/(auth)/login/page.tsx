import { redirect } from "next/navigation";
import { ArrowRight, Layers3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getUser } from "@/lib/auth/session";
import { flags } from "@/lib/env";
import { signIn, signInDemo } from "./actions";

export const metadata = { title: "Sign in" };

export default async function Login({ searchParams }: PageProps<"/login">) {
  if (await getUser()) redirect("/app");
  const { error } = await searchParams;
  return (
    <main className="mx-auto grid min-h-dvh max-w-6xl items-center gap-12 px-6 py-12 md:grid-cols-[1.15fr_1fr] md:gap-20 md:px-12">
      <section>
        <p className="mb-10 flex items-center gap-2 font-semibold text-brand"><Layers3 size={22} aria-hidden /> Lookthrough</p>
        <h1 className="max-w-lg font-serif text-5xl leading-[1.04] tracking-tight md:text-7xl">See which clients an event touches, in seconds.</h1>
        <p className="mt-5 max-w-sm text-base leading-relaxed text-muted-foreground">Portfolio exposure across Indian equities, funds, PMS, AIFs and unlisted shares.</p>
      </section>
      <section aria-labelledby="sign-in-title" className="rounded-lg border bg-card p-6 sm:p-9">
        <h2 id="sign-in-title" className="font-serif text-3xl">Sign in</h2>
        {error && <p role="alert" className="mt-3 text-sm text-negative">{error === "demo" ? "Demo sign-in is unavailable. Check that the demo accounts have been seeded." : "Check your email and password, then try again."}</p>}
        <form action={signIn} className="mt-6 grid gap-4">
          <label className="grid gap-2 text-sm font-medium">Email<Input type="email" name="email" required autoComplete="email" /></label>
          <label className="grid gap-2 text-sm font-medium">Password<Input type="password" name="password" required autoComplete="current-password" /></label>
          <Button type="submit" className="mt-1 min-h-10">Sign in <ArrowRight aria-hidden /></Button>
        </form>
        {flags.demoMode() && <div className="mt-6 grid gap-2 border-t pt-5">
          <form action={signInDemo.bind(null, "firm")}><Button variant="outline" className="min-h-10 w-full justify-between">Enter as demo PMS firm <ArrowRight aria-hidden /></Button></form>
          <form action={signInDemo.bind(null, "investor")}><Button variant="outline" className="min-h-10 w-full justify-between">Enter as demo investor <ArrowRight aria-hidden /></Button></form>
        </div>}
      </section>
    </main>
  );
}
