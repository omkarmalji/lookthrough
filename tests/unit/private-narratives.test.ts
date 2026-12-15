import { afterEach, expect, it, vi } from "vitest";
import { buildImpactCard } from "@/lib/llm/cards";
import { generateClientNote } from "@/lib/llm/notes";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("keeps portfolio text local and sends only public source facts to the writing model", async () => {
  vi.stubEnv("LLM_PROVIDER", "openai");
  vi.stubEnv("LLM_API_KEY", "test-key");
  const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({
    choices: [{ message: { content: JSON.stringify({ headline: "Market update", what_happened: "The exchange published the circular." }) } }],
  }));
  vi.stubGlobal("fetch", fetchMock);
  const event = {
    title: "Exchange circular", summary: "The exchange published the circular.", sourceName: "Exchange",
    type: "regulatory", publishedAt: "2026-12-15T07:00:00Z", sourceUrl: null, createdByOrgId: null,
  };
  const touched = [{
    instrumentId: "private-instrument-id", name: "Personal mandate", via: ["Confidential path"],
    exposure_inr: 237100, exposure_pct: 23.71, matched_via: "direct" as const,
  }];
  const audit = vi.fn(async () => {});
  const card = {
    orgId: "private-org-id", event, scope: { kind: "client", clientName: "Adeline Secret" } as const,
    exposureInr: 237100, exposurePct: 23.71, touched, factors: [], analogues: [], audit,
  };
  const note = { clientFirstName: "Adeline", event, exposureInr: 237100, exposurePct: 23.71, touched };

  expect((await buildImpactCard(card)).body).toMatchObject({
    headline: "Market update", what_happened: "The exchange published the circular.",
    why_it_touches_you: expect.stringContaining("23.7%"),
  });
  expect((await generateClientNote(card.orgId, note, audit)).output.body_md).toContain("Hi Adeline,");
  expect(fetchMock).toHaveBeenCalledTimes(2);
  for (const [, init] of fetchMock.mock.calls) {
    const body = String(init.body);
    expect(body).toContain("Exchange circular");
    for (const value of ["Adeline", "private-org-id", "private-instrument-id", "Personal mandate", "Confidential path", "237100", "23.7"]) {
      expect(body).not.toContain(value);
    }
  }

  const privateEvent = { ...event, createdByOrgId: card.orgId, title: "Private company prospectus", type: "news" };
  expect((await buildImpactCard({ ...card, event: privateEvent })).model).toBe("template");
  expect((await generateClientNote(card.orgId, { ...note, event: privateEvent }, audit)).model).toBe("template");
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
