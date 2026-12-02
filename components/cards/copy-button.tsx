"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function CopyButton({ text, label = "Copy summary" }: { text: string; label?: string }) {
  return <Button variant="ghost" size="sm" onClick={async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied to clipboard");
    } catch {
      toast.error("Clipboard unavailable. Select and copy the text.");
    }
  }}><Copy aria-hidden />{label}</Button>;
}
