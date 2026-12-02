"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { saveSettings } from "@/app/(app)/app/settings/actions";

export function SettingsForm({ section, children }: { section: "profile" | "workspace" | "client"; children: React.ReactNode }) {
  const [message, setMessage] = useState<{ ok: boolean; message: string }>();
  const [busy, setBusy] = useState(false);
  return <form action={async (form) => {
    setBusy(true);
    setMessage(undefined);
    try { setMessage(await saveSettings(form)); }
    catch { setMessage({ ok: false, message: "Could not save. Try again." }); }
    finally { setBusy(false); }
  }} className="grid gap-3">
    <input type="hidden" name="section" value={section} />
    {children}
    <div className="flex flex-wrap items-center gap-2">
      <Button type="submit" variant="outline" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
      {message && <p role={message.ok ? "status" : "alert"} className={`text-xs ${message.ok ? "text-brand" : "text-negative"}`}>{message.message}</p>}
    </div>
  </form>;
}
