"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export function ProfileSaveForm({ saveAction, children }: {
  saveAction: (form: FormData) => Promise<{ ok: boolean; message: string }>;
  children: ReactNode;
}) {
  const [result, setResult] = useState<{ ok: boolean; message: string }>();
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setResult(undefined);
    startTransition(async () => {
      try {
        setResult(await saveAction(form));
      } catch {
        setResult({ ok: false, message: "The company profile could not be saved. Try again." });
      }
    });
  }

  return <form method="post" onSubmit={submit} className="space-y-4">
    <fieldset disabled={pending} className="space-y-4">{children}</fieldset>
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save company profile"}</Button>
      {result && <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-sm text-brand" : "text-sm text-negative"}>{result.message}</p>}
    </div>
  </form>;
}
