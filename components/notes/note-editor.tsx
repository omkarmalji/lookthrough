"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { CopyButton } from "@/components/cards/copy-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DISCLAIMER } from "@/lib/compliance/disclaimer";
import { stripDashes } from "@/lib/compliance/guard";
import { saveNote } from "@/app/(app)/app/notes/actions";
import { parseNote, type Inline } from "@/lib/format/note-markdown";

function Inlines({ parts }: { parts: Inline[] }) {
  return <>{parts.map((part, i) => part.bold ? <strong key={i} className="font-semibold">{part.text}</strong> : <span key={i}>{part.text}</span>)}</>;
}

export function NoteEditor({ id, body, status, footer }: { id: string; body: string; status: "draft" | "final"; footer: string }) {
  const [text, setText] = useState(body);
  const [saved, setSaved] = useState(body);
  const [saving, setSaving] = useState(false);
  const [currentStatus, setCurrentStatus] = useState(status);
  const [feedback, setFeedback] = useState("");
  const normalized = stripDashes(text.trim());
  const edited = normalized !== saved;
  return <>
    <div className="grid gap-5 lg:grid-cols-2">
      <form action={async (form) => {
        setSaving(true);
        setFeedback("");
        try {
          const result = await saveNote(form);
          setFeedback(result.message);
          if (result.ok) {
            setSaved(normalized);
            setText(normalized);
            setCurrentStatus(form.get("status") === "final" ? "final" : "draft");
          }
        } catch {
          setFeedback("The note could not be saved. Try again.");
        } finally {
          setSaving(false);
        }
      }} className="rounded-lg border bg-card p-4 sm:p-5">
        <input type="hidden" name="id" value={id} />
        <label className="grid gap-2 text-sm font-medium">Note text
          <Textarea name="body" value={text} onChange={(event) => setText(event.target.value)} required maxLength={12000}
            className="min-h-80 text-base leading-relaxed" disabled={saving} />
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="submit" name="status" value="draft" variant="outline" disabled={saving}>Save draft</Button>
          <Button type="submit" name="status" value="final" disabled={saving}>{currentStatus === "final" ? "Save final" : "Mark final"}</Button>
        </div>
        <p className="mt-3 min-h-4 text-xs text-muted-foreground" role="status">{saving ? "Saving note…" : feedback || (edited ? "Unsaved changes" : currentStatus === "final" ? "Final" : "Draft")}</p>
      </form>
      <section aria-labelledby="preview-title" className="rounded-lg border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="preview-title" className="font-serif text-2xl">Preview</h2>
          <div className="flex flex-wrap gap-1">
            <CopyButton label="Copy note" text={[normalized, footer, DISCLAIMER].filter(Boolean).join("\n\n")} />
            {edited ? <Button variant="ghost" size="sm" disabled title="Save changes before downloading"><Download aria-hidden /> Download PDF</Button>
              : <a href={`/api/notes/${id}`} className={buttonVariants({ variant: "ghost", size: "sm" })}><Download aria-hidden /> Download PDF</a>}
          </div>
        </div>
        <div className="mt-5 break-words text-sm leading-relaxed">
          {parseNote(normalized).map((block, i) => block.kind === "heading"
            ? <p key={i} className="mb-2 mt-4 font-serif text-lg"><Inlines parts={block.text} /></p>
            : block.kind === "list"
              ? <ul key={i} className="mb-3 list-disc space-y-1 pl-5">{block.items.map((item, j) => <li key={j}><Inlines parts={item} /></li>)}</ul>
              : <p key={i} className="mb-3">{block.lines.map((line, j) => <span key={j}>{j > 0 && <br />}<Inlines parts={line} /></span>)}</p>)}
        </div>
        <footer className="mt-5 border-t pt-3 text-xs text-muted-foreground">
          {footer && <p className="mb-2 font-medium">{footer}</p>}<p>{DISCLAIMER}</p>
        </footer>
      </section>
    </div>
    {edited && <button className="mt-2 text-xs text-muted-foreground underline" type="button" onClick={() => { setText(saved); toast.info("Showing the saved note"); }}>Restore saved text</button>}
  </>;
}
