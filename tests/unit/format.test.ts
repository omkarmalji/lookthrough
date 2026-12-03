import { describe, expect, it } from "vitest";
import { formatInr, formatInrShort, formatPct, formatSignedPct } from "@/lib/format/money";
import { formatDate, formatDateTime, formatRelativeDay, istDateString, startOfIstDay } from "@/lib/format/dates";

describe("money", () => {
  it("uses Indian grouping", () => {
    expect(formatInr(1234567)).toBe("₹12,34,567");
    expect(formatInr(-5000)).toBe("-₹5,000");
    expect(formatInr(null)).toBe("-");
  });
  it("short forms in lakh and crore", () => {
    expect(formatInrShort(1240000)).toBe("₹12.4 L");
    expect(formatInrShort(32000000)).toBe("₹3.2 Cr");
    expect(formatInrShort(150000)).toBe("₹1.5 L");
    expect(formatInrShort(12500000000)).toBe("₹1,250 Cr");
    expect(formatInrShort(45300)).toBe("₹45,300");
    expect(formatInrShort(10000000)).toBe("₹1 Cr");
  });
  it("percentages", () => {
    expect(formatPct(11.44)).toBe("11.4%");
    expect(formatSignedPct(2.35)).toBe("+2.4%");
    expect(formatSignedPct(-1.1)).toBe("-1.1%");
  });
});

describe("dates in IST", () => {
  it("formats in Asia/Kolkata", () => {
    expect(formatDate("2026-12-01T20:00:00Z")).toBe("2 Dec 2026");
    expect(formatDateTime("2026-12-02T03:45:00Z")).toBe("2 Dec 2026, 09:15 IST");
    expect(istDateString(new Date("2026-12-01T19:00:00Z"))).toBe("2026-12-02");
  });
  it("start of IST day", () => {
    expect(startOfIstDay(new Date("2026-12-02T10:00:00Z")).toISOString()).toBe("2026-12-01T18:30:00.000Z");
  });
  it("relative day", () => {
    const now = new Date("2026-12-02T10:00:00Z");
    expect(formatRelativeDay("2026-12-02T01:00:00Z", now)).toBe("Today");
    expect(formatRelativeDay("2026-12-01T10:00:00Z", now)).toBe("Yesterday");
    expect(formatRelativeDay("2026-11-29T10:00:00Z", now)).toBe("3 days ago");
  });
});

describe("note markdown", () => {
  it("renders bold, bullets and headings without raw markers", async () => {
    const { parseNote, noteSections } = await import("@/lib/format/note-markdown");
    const md = "Hi Riya,\n\n**Portfolio impact**\n- InterGlobe Aviation: ₹1.21 Cr\n- Reliance: ₹88.5 L\n\n## Next\nThanks";
    const blocks = parseNote(md);
    expect(blocks.map((b) => b.kind)).toEqual(["paragraph", "paragraph", "list", "heading", "paragraph"]);
    expect(blocks[1]).toEqual({ kind: "paragraph", lines: [[{ text: "Portfolio impact", bold: true }]] });
    expect(noteSections(md).flatMap((s) => s.lines).join("\n")).not.toMatch(/\*\*|^- |##/m);
    expect(noteSections(md)[2].lines[0]).toBe("• InterGlobe Aviation: ₹1.21 Cr");
  });
});

describe("feed text", () => {
  it("decodes named, numeric and double-encoded entities", async () => {
    const { textFromHtml } = await import("@/lib/ingestion/normalize");
    expect(textFromHtml("Auction for &amp;#8377;36,000 crore &amp; more")).toBe("Auction for ₹36,000 crore & more");
    expect(textFromHtml("<b>Repo</b> &#x20B9;5")).toBe("Repo ₹5");
  });
});
