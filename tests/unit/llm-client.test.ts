import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { llmProvider } from "@/lib/env";
import { generateStructured, LlmRateLimitError, models, resetLlmCooldowns } from "@/lib/llm/client";
import { CardNarrative } from "@/lib/llm/schemas";

const KEYS = ["LLM_PROVIDER", "LLM_API_KEY", "LLM_BASE_URL", "ANTHROPIC_API_KEY", "LLM_MODEL_WRITE", "LLM_MODEL_FAST"];

beforeEach(() => {
  for (const key of KEYS) vi.stubEnv(key, "");
  resetLlmCooldowns();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("llmProvider", () => {
  it("is null without keys", () => expect(llmProvider()).toBeNull());
  it("prefers an OpenAI-compatible key when no provider is named", () => {
    vi.stubEnv("LLM_API_KEY", "k");
    vi.stubEnv("ANTHROPIC_API_KEY", "a");
    expect(llmProvider()).toBe("openai");
  });
  it("honours an explicit provider", () => {
    vi.stubEnv("LLM_API_KEY", "k");
    vi.stubEnv("ANTHROPIC_API_KEY", "a");
    vi.stubEnv("LLM_PROVIDER", "anthropic");
    expect(llmProvider()).toBe("anthropic");
  });
  it("defaults models to the provider family", () => {
    vi.stubEnv("LLM_API_KEY", "k");
    expect(models.write()).toBe("openai/gpt-oss-120b");
    expect(models.fast()).toBe("openai/gpt-oss-20b");
  });
});

describe("OpenAI-compatible path", () => {
  const args = { model: "openai/gpt-oss-120b", system: "s", user: "u", schema: CardNarrative };
  const narrative = { headline: "Brent rose", what_happened: "Brent rose 8%.", why_it_touches_you: "You hold oil names." };

  beforeEach(() => vi.stubEnv("LLM_API_KEY", "test-key"));

  it("returns null without a key", async () => {
    vi.stubEnv("LLM_API_KEY", "");
    expect(await generateStructured(args)).toBeNull();
  });

  it("sends a JSON schema and parses the reply", async () => {
    const fetchMock = vi.fn(async () => Response.json({ choices: [{ message: { content: JSON.stringify(narrative) } }] }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await generateStructured(args)).toEqual(narrative);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    const body = JSON.parse(init.body as string);
    expect(body.response_format.json_schema.schema.required).toEqual(["headline", "what_happened", "why_it_touches_you"]);
    expect(body.response_format.json_schema.schema.$schema).toBeUndefined();
    expect(body.reasoning_effort).toBe("low");
  });

  it("rejects output that does not match the schema", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ choices: [{ message: { content: "{\"headline\":1}" } }] })));
    await expect(generateStructured(args)).rejects.toThrow(/schema/);
  });

  it("cools down after a long rate limit instead of calling again", async () => {
    const fetchMock = vi.fn(async () => new Response("slow down", { status: 429, headers: { "retry-after": "40" } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(generateStructured(args)).rejects.toBeInstanceOf(LlmRateLimitError);
    await expect(generateStructured(args)).rejects.toBeInstanceOf(LlmRateLimitError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
