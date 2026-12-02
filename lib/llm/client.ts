import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";

export const models = {
  write: () => process.env.LLM_MODEL_WRITE || "claude-sonnet-5-5",
  fast: () => process.env.LLM_MODEL_FAST || "claude-haiku-5-5",
};

export function llmAvailable(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  client ??= new Anthropic({ maxRetries: 2, timeout: 60_000 });
  return client;
}

export class LlmRefusalError extends Error {}

/**
 * One structured call: the response is constrained to the Zod schema
 * (structured outputs) and parsed. Returns null when no key is configured.
 */
export async function generateStructured<S extends z.ZodType>(args: {
  model: string;
  system: string;
  user: string;
  schema: S;
  maxTokens?: number;
  effort?: "low" | "medium" | "high";
}): Promise<z.infer<S> | null> {
  if (!llmAvailable()) return null;
  const response = await getClient().messages.parse({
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
