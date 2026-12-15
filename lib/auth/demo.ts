/**
 * Shared sample accounts. They hold synthetic data only and are what `/demo`
 * signs visitors into. Real client data must never sit in an org these users
 * belong to; the seed refuses to write into a non-demo org.
 */
export const demoAccounts = {
  firm: { email: "sample-firm@demo.local", name: "Sample Capital PMS" },
  investor: { email: "investor@demo.local", name: "Demo Investor" },
  admin: { email: "admin@demo.local", name: "Demo Administrator" },
} as const;

export const samplePortfolioName = "Sample consolidated portfolio";

/** The private workspace that holds real client data. The login page signs into it by password. */
export function privateAccountEmail() {
  return process.env.PRIVATE_ACCOUNT_EMAIL || "firm@demo.local";
}

export function publicDemoEnabled() {
  return process.env.DEMO_MODE === "true" && process.env.PUBLIC_DEMO_ENTRY === "true";
}

/** Sample workspaces are shared by every visitor, so they are read only. */
export const DEMO_READ_ONLY = {
  ok: false as const,
  message: "This is a shared sample workspace, so saving is switched off. Everything else works as it would for your firm.",
};

export function isSampleWorkspace(org: { isDemo: boolean }) {
  return org.isDemo;
}
