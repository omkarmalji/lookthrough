import { formatPct } from "@/lib/format/money";

export function dailySummary(firm: boolean, summary: { eventCount: number; affected: number; clientCount: number; investorPct: number }) {
  const { eventCount, affected, clientCount, investorPct } = summary;
  if (!eventCount) return "Nothing important changed for your holdings today";
  const events = `${eventCount} ${eventCount === 1 ? "event touched" : "events touched"}`;
  return firm
    ? `${events} ${affected} of your ${clientCount} ${clientCount === 1 ? "client" : "clients"} today.`
    : `${events} about ${formatPct(investorPct)} of your portfolio since yesterday.`;
}
