"use client";

import { Button } from "@/components/ui/button";

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return <section role="alert" className="rounded-lg border bg-card p-6">
    <h1 className="font-serif text-3xl">This page could not load</h1>
    <p className="mt-2 text-sm text-muted-foreground">Try again to reconnect to your workspace.</p>
    <Button className="mt-4" type="button" variant="outline" onClick={reset}>Try again</Button>
  </section>;
}
