import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireFirm } from "@/lib/auth/session";
import { getNote } from "@/lib/db/queries/notes";
import { firmFooter } from "@/lib/compliance/disclaimer";
import { stripDashes } from "@/lib/compliance/guard";
import { PageHeading } from "@/components/page-heading";
import { NoteEditor } from "@/components/notes/note-editor";

export const metadata = { title: "Client note" };

export default async function Note({ params }: PageProps<"/app/notes/[id]">) {
  const scope = await requireFirm();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const item = await getNote(scope, id);
  if (!item) notFound();
  return <>
    <Link href="/app/notes" className="mb-4 inline-block text-sm text-brand hover:underline">Back to notes</Link>
    <PageHeading title={`Note for ${stripDashes(item.client.name)}`} description={stripDashes(item.event?.title ?? "Client update")} />
    <NoteEditor id={id} body={item.note.bodyMd} status={item.note.status} footer={stripDashes(firmFooter(scope.org.name, scope.org.sebiRegNo))} />
  </>;
}
