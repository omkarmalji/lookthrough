export const demoAccounts = {
  firm: { email: "firm@demo.local", name: "Demo Capital PMS" },
  investor: { email: "investor@demo.local", name: "Demo Investor" },
  admin: { email: "admin@demo.local", name: "Demo Administrator" },
} as const;

export const samplePortfolioName = "Sample consolidated portfolio";

export function publicDemoEnabled() {
  return process.env.DEMO_MODE === "true" && process.env.PUBLIC_DEMO_ENTRY === "true";
}
