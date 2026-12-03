import { z } from "zod";
import { requireFirm } from "@/lib/auth/session";
import { getNote } from "@/lib/db/queries/notes";
import { DISCLAIMER, firmFooter } from "@/lib/compliance/disclaimer";
import { formatDate } from "@/lib/format/dates";
import { documentResponse } from "@/lib/pdf/document";
import { noteSections } from "@/lib/format/note-markdown";

export async function GET(_request: Request, { params }: RouteContext<"/api/notes/[id]">) {
  const scope = await requireFirm();
  const { id } = await params;
  const item = z.uuid().safeParse(id).success ? await getNote(scope, id) : null;
  if (!item) return new Response("Note unavailable", { status: 404 });
  return documentResponse({
    file: `lookthrough-client-note-${id.slice(0, 8)}.pdf`,
    title: item.event?.title ?? "Client update", date: formatDate(item.note.updatedAt),
    sections: noteSections(item.note.bodyMd),
    footer: [firmFooter(scope.org.name, scope.org.sebiRegNo), DISCLAIMER],
  });
}
