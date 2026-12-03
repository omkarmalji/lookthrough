/**
 * The small Markdown subset client notes use: paragraphs, "-" or "*" bullets,
 * "#" headings and **bold**. Shared by the on-screen preview and the PDF.
 */
export type Inline = { text: string; bold: boolean };
export type NoteBlock =
  | { kind: "heading"; text: Inline[] }
  | { kind: "paragraph"; lines: Inline[][] }
  | { kind: "list"; items: Inline[][] };

const BULLET = /^\s*[-*•]\s+/;
const HEADING = /^\s*#{1,4}\s+/;

export function parseInline(text: string): Inline[] {
  return text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((part) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4
      ? { text: part.slice(2, -2), bold: true }
      : { text: part.replace(/\*\*/g, ""), bold: false });
}

export function parseNote(markdown: string): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  for (const paragraph of markdown.split(/\n\s*\n/)) {
    let text: Inline[][] = [];
    let list: Inline[][] = [];
    const flushText = () => { if (text.length) blocks.push({ kind: "paragraph", lines: text }); text = []; };
    const flushList = () => { if (list.length) blocks.push({ kind: "list", items: list }); list = []; };
    for (const raw of paragraph.split("\n")) {
      const line = raw.trimEnd();
      if (!line.trim()) continue;
      if (BULLET.test(line)) { flushText(); list.push(parseInline(line.replace(BULLET, ""))); continue; }
      flushList();
      if (HEADING.test(line)) { flushText(); blocks.push({ kind: "heading", text: parseInline(line.replace(HEADING, "")) }); continue; }
      text.push(parseInline(line));
    }
    flushText();
    flushList();
  }
  return blocks;
}

export const plain = (inline: Inline[]) => inline.map((part) => part.text).join("");

/** Plain text sections for the PDF: headings, bullet lines prefixed with a dot, paragraph lines. */
export function noteSections(markdown: string): { lines: string[] }[] {
  return parseNote(markdown).map((block) =>
    block.kind === "heading" ? { lines: [plain(block.text)] }
      : block.kind === "list" ? { lines: block.items.map((item) => `• ${plain(item)}`) }
        : { lines: block.lines.map(plain) });
}
