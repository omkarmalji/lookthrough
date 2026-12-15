"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { ArrowUpRight, CalendarDays, Compass, ChartPie, FileText, FolderUp, Globe, Landmark, Layers3, LineChart, LogOut, Menu, Moon, Newspaper, Settings, Sun, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { signInDemo, signOut } from "@/app/(auth)/login/actions";
import { cn } from "@/lib/utils";
import { DemoTour, startDemoTour } from "@/components/demo/demo-tour";
import { PrototypePrices } from "@/components/prototype-prices";

const contactUrl = process.env.NEXT_PUBLIC_DEMO_CONTACT_URL;

export function AppShell({ children, name, firm, demo, publicDemo, admin, prototypePrices }: {
  children: React.ReactNode; name: string; firm: boolean; demo: boolean; publicDemo: boolean; admin: boolean; prototypePrices: boolean;
}) {
  const path = usePathname();
  const { setTheme, resolvedTheme } = useTheme();
  const primary = [
    { href: "/app", label: "Today", icon: Newspaper },
    { href: "/app/events", label: "Events", icon: CalendarDays },
    { href: "/app/global", label: "Global", icon: Globe },
    { href: "/app/portfolio", label: "Portfolio", icon: Wallet },
    { href: "/app/exposure", label: "Exposure", icon: ChartPie },
  ];
  const secondary = [
    { href: "/app/private-markets", label: "Private markets", icon: Landmark },
    ...(firm ? [{ href: "/app/clients", label: "Clients", icon: Users }, { href: "/app/notes", label: "Notes", icon: FileText }] : []),
    { href: "/app/briefing", label: "Daily briefing", icon: FileText },
    { href: "/app/import", label: "Import holdings", icon: FolderUp },
    { href: "/app/settings", label: "Settings", icon: Settings },
    ...(admin ? [{ href: "/admin", label: "Admin", icon: ArrowUpRight }] : []),
  ];
  const current = (href: string) => href === "/app" ? path === href : path === href || path.startsWith(`${href}/`);
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[228px_minmax(0,1fr)] print:block">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:m-3 focus:rounded-lg focus:bg-card focus:p-3">Skip to content</a>
      <aside className="no-print sticky top-0 hidden h-dvh flex-col border-r bg-card px-4 pt-7 lg:flex">
        <Link href="/app" className="flex items-center gap-2 px-3 font-semibold tracking-tight"><Layers3 className="size-5 text-brand" aria-hidden /> Lookthrough</Link>
        <div className="mx-2 mt-8 border-b pb-4">
          <p className="truncate text-sm font-medium" title={name}>{name}</p>
          <p className="mt-1 text-xs text-muted-foreground">{demo ? "Demo workspace" : firm ? "Firm workspace" : "Investor workspace"}</p>
        </div>
        <nav aria-label="Workspace" className="mt-4 grid gap-1">
          {[...primary, ...secondary].map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={current(href) ? "page" : undefined}
              className={cn("flex min-h-10 items-center gap-3 rounded-md px-3 text-sm text-muted-foreground hover:bg-accent hover:text-foreground",
                current(href) && "bg-brand-soft font-medium text-brand")}>
              <Icon className="size-4" aria-hidden /> {label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto flex items-center justify-between border-t py-4">
          <Button variant="ghost" size="icon" aria-label="Switch colour theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
            <Moon className="dark:hidden" aria-hidden /><Sun className="hidden dark:block" aria-hidden />
          </Button>
          {publicDemo ? (
            <form action={signInDemo.bind(null, firm ? "investor" : "firm")}><Button variant="ghost">{firm ? "Investor demo" : "Firm demo"}</Button></form>
          ) : (
            <form action={signOut}><Button variant="ghost"><LogOut aria-hidden /> Sign out</Button></form>
          )}
        </div>
      </aside>
      <div className="min-w-0">
        <header className="no-print flex h-14 items-center justify-between border-b bg-card px-4 lg:px-8">
          <Link href="/app" className="flex items-center gap-2 font-semibold lg:hidden"><Layers3 className="size-4 text-brand" aria-hidden /> Lookthrough</Link>
          <p className="hidden text-xs font-medium tracking-wide text-muted-foreground lg:block">Portfolio intelligence</p>
          <div className="flex items-center gap-2">
            {prototypePrices && <PrototypePrices className="hidden sm:inline-flex" />}
            {demo && <span className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-xs text-muted-foreground"><LineChart className="size-3" aria-hidden /> Sample workspace</span>}
            {demo && <Button variant="outline" size="sm" onClick={startDemoTour}><Compass aria-hidden /> Tour</Button>}
          </div>
        </header>
        {demo && <div className="no-print flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b bg-brand-soft px-4 py-2.5 text-sm text-foreground lg:px-8">
          <p className="min-w-0">
            You are exploring {firm ? "a sample PMS book with fictional clients" : "a sample investor portfolio"}. Every page works; saving is switched off.
          </p>
          <div className="flex items-center gap-3">
            <button type="button" onClick={startDemoTour} className="font-medium text-brand hover:underline">Take the guided tour</button>
            {contactUrl && <a href={contactUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-brand hover:underline">Talk to us <ArrowUpRight className="size-3.5" aria-hidden /></a>}
          </div>
        </div>}
        <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-4 pb-24 pt-7 outline-none sm:px-7 lg:px-10 lg:py-10 print:p-0">{children}</main>
      </div>
      {demo && <DemoTour firm={firm} />}
      <nav aria-label="Mobile workspace" className="no-print fixed inset-x-0 bottom-0 z-20 grid grid-cols-6 border-t bg-card px-1 pb-[env(safe-area-inset-bottom)] lg:hidden">
        {primary.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={current(href) ? "page" : undefined} className={cn("flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground", current(href) && "text-brand")}>
            <Icon className="size-4" aria-hidden /> {label}
          </Link>
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger asChild><button className="flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground"><Menu className="size-4" aria-hidden /> More</button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="top" className="w-48">
            <DropdownMenuLabel className="truncate">{name}</DropdownMenuLabel>
            {secondary.map(({ href, label }) => <DropdownMenuItem key={href} asChild><Link href={href}>{label}</Link></DropdownMenuItem>)}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>Switch colour theme</DropdownMenuItem>
            <form action={publicDemo ? signInDemo.bind(null, firm ? "investor" : "firm") : signOut}>
              <button type="submit" className="w-full rounded-md px-2 py-2 text-left text-sm hover:bg-accent">
                {publicDemo ? (firm ? "Investor demo" : "Firm demo") : "Sign out"}
              </button>
            </form>
          </DropdownMenuContent>
        </DropdownMenu>
      </nav>
    </div>
  );
}
