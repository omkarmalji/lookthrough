"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { startJob } from "@/app/admin/actions";

export function JobButton({ job, primary }: { job: string; primary?: boolean }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  return <form className="grid justify-items-start gap-1" action={async (form) => {
    setPending(true);
    setMessage("");
    try { setMessage((await startJob(form)).message); }
    catch { setMessage("Job could not start. Try again."); }
    finally { setPending(false); }
  }}>
    <input type="hidden" name="job" value={job} />
    <Button variant={primary ? "default" : "outline"} type="submit" disabled={pending}>{pending ? "Running…" : primary ? "Run all" : "Run now"}</Button>
    {message && <p role="status" className="text-xs text-muted-foreground">{message}</p>}
  </form>;
}
