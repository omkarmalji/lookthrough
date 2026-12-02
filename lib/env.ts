/** Server-side env access with clear errors for required keys. */
export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name}. Add it to .env.local (see .env.example).`);
  return v;
}

export const flags = {
  demoMode: () => process.env.DEMO_MODE === "true",
  hasLlm: () => Boolean(process.env.ANTHROPIC_API_KEY),
  hasFred: () => Boolean(process.env.FRED_API_KEY),
  bseEnabled: () => process.env.ENABLE_BSE_SOURCE === "true",
  unlicensedPrices: () => process.env.ALLOW_UNLICENSED_PRICES === "true",
};
