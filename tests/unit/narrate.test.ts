import { expect, it, vi } from "vitest";
import type { AuditEntry } from "@/lib/llm/audit";
import { guardedGenerate } from "@/lib/llm/narrate";

it("audits both blocked attempts and returns the neutral template", async () => {
  const entries: AuditEntry[] = [];
  const generate = vi.fn<(strict: boolean) => Promise<{ headline: string }>>(async () => ({ headline: "investors should consider selling" }));
  const result = await guardedGenerate({
    purpose: "impact_card", orgId: null, model: "test-model", promptVersion: "card-v1",
    input: { event: "Oil rose" }, generate, template: () => ({ headline: "Oil rose" }),
    audit: async (entry) => { entries.push(entry); },
  });
  expect(generate.mock.calls).toEqual([[false], [true]]);
  expect(result).toMatchObject({ output: { headline: "Oil rose" }, fallbackUsed: true });
  expect(entries).toHaveLength(3);
  for (const blocked of entries.slice(0, 2)) {
    expect(blocked.passed).toBe(false);
    expect(blocked.blockedTerms).toEqual(expect.arrayContaining(["sell", "consider"]));
    expect(blocked.inputHash).toMatch(/^[a-f0-9]{64}$/);
  }
  expect(entries[2]).toMatchObject({ passed: true, model: "template", fallbackUsed: true });
});
