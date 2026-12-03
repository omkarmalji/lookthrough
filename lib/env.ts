/** Server-side env access with clear errors for required keys. */
export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name}. Add it to .env.local (see .env.example).`);
  return v;
}

export type LlmProvider = "anthropic" | "openai";

/**
 * Which LLM backend is configured. An explicit LLM_PROVIDER wins; otherwise
 * LLM_API_KEY means an OpenAI-compatible endpoint (Groq by default) and
 * ANTHROPIC_API_KEY means Anthropic. Null when no key is set.
 */
export function llmProvider(): LlmProvider | null {
  const explicit = process.env.LLM_PROVIDER;
  if (explicit === "openai") return process.env.LLM_API_KEY ? "openai" : null;
  if (explicit === "anthropic") return process.env.ANTHROPIC_API_KEY ? "anthropic" : null;
  if (process.env.LLM_API_KEY) return "openai";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  return null;
}

export const DEFAULT_LLM_BASE_URL = "https://api.groq.com/openai/v1";

/** Short label for the settings page, without exposing keys. */
export function llmLabel(): string {
  const provider = llmProvider();
  if (provider === "anthropic") return "Anthropic";
  if (provider === "openai") {
    try {
      return new URL(process.env.LLM_BASE_URL || DEFAULT_LLM_BASE_URL).hostname.replace(/^api\./, "");
    } catch {
      return "OpenAI-compatible";
    }
  }
  return "Not connected";
}

export const flags = {
  demoMode: () => process.env.DEMO_MODE === "true",
  hasLlm: () => llmProvider() !== null,
  hasFred: () => Boolean(process.env.FRED_API_KEY),
  bseEnabled: () => process.env.ENABLE_BSE_SOURCE === "true",
  unlicensedPrices: () => process.env.ALLOW_UNLICENSED_PRICES === "true",
};
