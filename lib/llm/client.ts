import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { DEFAULT_LLM_BASE_URL, llmProvider } from "@/lib/env";

const DEFAULT_MODELS = {
  anthropic: { write: "claude-sonnet-5-5", fast: "claude-haiku-5-5" },
  openai: { write: "openai/gpt-oss-120b", fast: "openai/gpt-oss-20b" },
};

export const models = {
  write: () => process.env.LLM_MODEL_WRITE || DEFAULT_MODELS[llmProvider() ?? "anthropic"].write,
  fast: () => process.env.LLM_MODEL_FAST || DEFAULT_MODELS[llmProvider() ?? "anthropic"].fast,
};

export function llmAvailable(): boolean {
  return llmProvider() !== null;
}

export class LlmRefusalError extends Error {}
export class LlmRateLimitError extends Error {}

type StructuredArgs<S extends z.ZodType> = {
  model: string;
  system: string;
  user: string;
  schema: S;
  maxTokens?: number;
  effort?: "low" | "medium" | "high";
};

/**
 * One structured call: the response is constrained to the Zod schema and
 * parsed. Returns null when no key is configured. Throws on refusal, schema
 * mismatch or rate limit, so callers fall back to templates.
 */
export async function generateStructured<S extends z.ZodType>(args: StructuredArgs<S>): Promise<z.infer<S> | null> {
  const provider = llmProvider();
  if (provider === "openai") return openaiStructured(args);
  if (provider === "anthropic") return anthropicStructured(args);
  return null;
}

let anthropic: Anthropic | null = null;
async function anthropicStructured<S extends z.ZodType>(args: StructuredArgs<S>): Promise<z.infer<S>> {
  anthropic ??= new Anthropic({ maxRetries: 2, timeout: 60_000 });
  const response = await anthropic.messages.parse({
    model: args.model,
    max_tokens: args.maxTokens ?? 4000,
    system: args.system,
    messages: [{ role: "user", content: args.user }],
    output_config: { format: zodOutputFormat(args.schema), effort: args.effort ?? "low" },
  });
  if (response.stop_reason === "refusal") throw new LlmRefusalError("Model declined the request");
  if (response.parsed_output == null) throw new Error("Model output did not match the schema");
  return response.parsed_output as z.infer<S>;
}

/**
 * Free tiers have tight per-minute token caps. After a long 429 we stop
 * calling that model until the window resets, so a big batch (Run all)
 * degrades to templates quickly instead of stalling.
 */
const cooldownUntil = new Map<string, number>();
const MAX_INLINE_WAIT_S = 6;

export function resetLlmCooldowns() {
  cooldownUntil.clear();
}

/** JSON schema for response_format, without draft metadata some providers reject. */
export function toResponseSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { unrepresentable: "any" }) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

function retryAfterSeconds(response: Response): number {
  const header = Number(response.headers.get("retry-after"));
  return Number.isFinite(header) && header > 0 ? header : 30;
}

async function openaiStructured<S extends z.ZodType>(args: StructuredArgs<S>, attempt = 0): Promise<z.infer<S>> {
  const until = cooldownUntil.get(args.model) ?? 0;
  if (Date.now() < until) throw new LlmRateLimitError(`Rate limited for ${Math.ceil((until - Date.now()) / 1000)}s`);

  const baseUrl = (process.env.LLM_BASE_URL || DEFAULT_LLM_BASE_URL).replace(/\/+$/, "");
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.LLM_API_KEY}` },
    signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({
      model: args.model,
      messages: [{ role: "system", content: args.system }, { role: "user", content: args.user }],
      response_format: { type: "json_schema", json_schema: { name: "output", schema: toResponseSchema(args.schema) } },
      max_completion_tokens: args.maxTokens ?? 2500,
      temperature: 0.2,
      ...(/gpt-oss/.test(args.model) && { reasoning_effort: args.effort ?? "low" }),
    }),
  });

  if (response.status === 429) {
    const wait = retryAfterSeconds(response);
    if (attempt === 0 && wait <= MAX_INLINE_WAIT_S) {
      await new Promise((resolve) => setTimeout(resolve, wait * 1000));
      return openaiStructured(args, 1);
    }
    cooldownUntil.set(args.model, Date.now() + wait * 1000);
    throw new LlmRateLimitError(`Rate limited for ${wait}s`);
  }
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`LLM request failed (${response.status}): ${detail}`);
  }

  const data = (await response.json()) as {
    choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }[];
  };
  const message = data.choices?.[0]?.message;
  if (message?.refusal) throw new LlmRefusalError("Model declined the request");
  const content = message?.content;
  if (!content) throw new Error("Model returned no content");
  const parsed = args.schema.safeParse(JSON.parse(content));
  if (!parsed.success) throw new Error("Model output did not match the schema");
  return parsed.data as z.infer<S>;
}
