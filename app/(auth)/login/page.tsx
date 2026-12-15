import { redirect } from "next/navigation";
import { ArrowRight, Layers3 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getUser } from "@/lib/auth/session";
import { publicDemoEnabled } from "@/lib/auth/demo";
import { signIn } from "./actions";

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
        <h2 id="sign-in-title" className="font-serif text-3xl">Private workspace</h2>
        <p className="mt-2 text-sm text-muted-foreground">Enter the workspace password to continue.</p>
        {error && <p role="alert" className="mt-3 text-sm text-negative">{error === "demo" ? "The sample workspace is unavailable right now. Please try again shortly." : "That password did not work. Try again."}</p>}
        <form action={signIn} className="mt-6 grid gap-4">
          <label className="grid gap-2 text-sm font-medium">Password<Input type="password" name="password" required autoComplete="current-password" autoFocus /></label>
          <details className="text-sm text-muted-foreground">
            <summary className="cursor-pointer select-none">Sign in with an email instead</summary>
            <label className="mt-3 grid gap-2 font-medium text-foreground">Email<Input type="email" name="email" autoComplete="email" /></label>
          </details>
          <Button type="submit" className="mt-1 min-h-10">Sign in <ArrowRight aria-hidden /></Button>
        </form>
        {publicDemoEnabled() && <div className="mt-6 border-t pt-5">
          {/* Plain anchor: /demo signs in, so it must never be prefetched. */}
          <a href="/demo" className={buttonVariants({ variant: "outline", className: "min-h-10 w-full justify-between" })}>Explore the sample workspace <ArrowRight aria-hidden /></a>
        </div>}
      </section>
    </main>
  );
}
