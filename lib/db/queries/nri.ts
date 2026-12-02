import { and, desc, eq, inArray, isNull, lte, lt, ne, or } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { eventFactors, events, factors, taxRules } from "@/lib/db/schema";
import { istDateString } from "@/lib/format/dates";
import { capitalGainRule, type CapitalGainRule } from "@/lib/nri/tax";

export async function getNriData(userId: string, orgId: string) {
  const now = new Date();
  return withUser(userId, async (tx) => {
    const [rules, related] = await Promise.all([
      tx.select().from(taxRules).where(lte(taxRules.effectiveFrom, istDateString(now))).orderBy(desc(taxRules.effectiveFrom)),
      tx.selectDistinct({ id: events.id, title: events.title, at: events.publishedAt }).from(events)
        .innerJoin(eventFactors, eq(eventFactors.eventId, events.id))
        .innerJoin(factors, eq(factors.id, eventFactors.factorId)).where(and(
          or(isNull(events.createdByOrgId), eq(events.createdByOrgId, orgId)),
          inArray(factors.slug, ["usd_inr", "nri_rules"]), ne(events.status, "ignored"), lt(events.publishedAt, now),
        )).orderBy(desc(events.publishedAt)).limit(4),
    ]);
    const selected: Record<string, CapitalGainRule> = {};
    for (const rule of rules) {
      const parsed = capitalGainRule.safeParse(rule.value);
      if (parsed.success && !selected[rule.key]) selected[rule.key] = parsed.data;
    }
    return { rules: selected, related };
  });
}
