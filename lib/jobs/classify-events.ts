import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { events, eventEntities, eventFactors, factors, instruments } from "@/lib/db/schema";
import { applyClassifierSeverity, ruleSeverity } from "@/lib/engine/severity";
import { keywordFactors } from "@/lib/ingestion/keyword-rules";
import { shortCompanyName } from "@/lib/ingestion/sources/google-news";
import { generateStructured, llmAvailable, models } from "@/lib/llm/client";
import { classifySystemPrompt, classifyUserPrompt } from "@/lib/llm/prompts/classify";
import { EventClassification } from "@/lib/llm/schemas";
import { safeFact } from "@/lib/llm/templates";
import { GLOBAL_WATCH_SLUGS } from "@/lib/reference/global";

// Symbols that are also everyday headline words ("BSE" the exchange, "OIL" the commodity). Their names still match.
const AMBIGUOUS_SYMBOLS = new Set(["BSE", "OIL"]);

const MODEL_BUDGET_MS = 180_000;

const score = (n: number) => Math.max(1, Math.min(3, Math.round(n)));

export async function classifyEvents() {
  const db = getDb();
  const [pending, factorList, universe] = await Promise.all([
    db.select().from(events).where(and(eq(events.status, "new"), isNull(events.createdByOrgId), ne(events.type, "manual")))
      .orderBy(asc(events.publishedAt)).limit(150),
    db.select().from(factors),
    db.select().from(instruments).where(and(isNull(instruments.ownerOrgId), eq(instruments.type, "equity_listed"))),
  ]);
  const factorsBySlug = new Map(factorList.map((item) => [item.slug, item.id]));
  const counts = { classified: 0, ignored: 0, fallback: 0, skipped: 0 };
  const deadline = Date.now() + MODEL_BUDGET_MS;
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  // Headlines say "HDFC Bank", not "HDFC Bank Limited". Short names need two words or eight letters to avoid common words.
  const names = universe.map((item) => {
    const full = plain(item.name), short = plain(shortCompanyName(item.name));
    return { item, full, short: short !== full && (short.includes(" ") || short.length >= 8) ? short : null };
  });
  for (const row of pending) {
    const raw = row.raw as { symbol?: string; bseCode?: string } | null;
    const found = new Set<string>();
    const title = ` ${plain(row.title)} `;
    const tokens = new Set(row.title.split(/[^A-Z0-9&-]+/));
    for (const { item, full, short } of names) {
      if ((raw?.symbol && raw.symbol === item.nseSymbol) || (raw?.bseCode && raw.bseCode === item.bseCode) ||
          (item.nseSymbol && item.nseSymbol.length >= 3 && !AMBIGUOUS_SYMBOLS.has(item.nseSymbol) && tokens.has(item.nseSymbol)) ||
          (full.length >= 5 && title.includes(` ${full} `)) || (short && title.includes(` ${short} `))) found.add(item.id);
    }
    const keywordHits = keywordFactors(row.title, row.summary ?? "");
    // Publisher news that names no listed company and no tracked factor cannot match a holding: skip the model call.
    if ((row.type === "news" || row.type === "geopolitical") && !found.size && !keywordHits.length) {
      const marked = await db.update(events).set({ status: "ignored" }).where(and(eq(events.id, row.id), eq(events.status, "new"))).returning();
      counts.skipped += marked.length;
      continue;
    }
    let modelResult: EventClassification | null = null;
    // Past the time budget, keyword rules classify the rest so a run always finishes within a function timeout.
    if (Date.now() < deadline) try {
      modelResult = await generateStructured({
        model: models.fast(), system: classifySystemPrompt(factorList), user: classifyUserPrompt(row), schema: EventClassification, maxTokens: 1200,
      });
    } catch { modelResult = null; }
    if (!modelResult) counts.fallback++;
    // War, Fed and oil stories stay even when the model sees no India angle: they feed the Global page.
    const globalWatch = keywordHits.some((hit) => GLOBAL_WATCH_SLUGS.has(hit.slug));
    if (modelResult && !modelResult.is_india_relevant && !globalWatch) {
      const marked = await db.update(events).set({ status: "ignored" }).where(and(eq(events.id, row.id), eq(events.status, "new"))).returning();
      counts.ignored += marked.length;
      continue;
    }
    const basis = ruleSeverity(row);
    const severity = applyClassifierSeverity(basis, modelResult?.severity, safeFact(modelResult?.reason ?? "", "source context"));
    for (const entity of modelResult?.entities ?? []) {
      const match = universe.find((item) => (entity.isin && entity.isin.toUpperCase() === item.isin)
        || (entity.nse_symbol && entity.nse_symbol.toUpperCase() === item.nseSymbol)
        || item.name.toLowerCase() === entity.name.toLowerCase());
      if (match) found.add(match.id);
    }
    const modelFactors = modelResult?.factors ?? [];
    // Keyword hits on global desks always tag the story, so it shows on the Global page even if the model left them out.
    const matchedFactors = modelFactors.length
      ? [...modelFactors, ...keywordHits.filter((hit) => GLOBAL_WATCH_SLUGS.has(hit.slug) && !modelFactors.some((item) => item.slug === hit.slug))]
      : keywordHits;
    const mapped = matchedFactors.flatMap((item) => {
      const factorId = factorsBySlug.get(item.slug);
      return factorId ? [{ eventId: row.id, factorId, direction: item.direction, magnitude: score(item.magnitude) }] : [];
    });
    await db.transaction(async (tx) => {
      const [updated] = await tx.update(events).set({ severity: severity.severity, severityReason: severity.reason, status: "classified" })
        .where(and(eq(events.id, row.id), eq(events.status, "new"))).returning({ id: events.id });
      if (!updated) return;
      if (found.size) await tx.insert(eventEntities).values([...found].map((instrumentId) => ({ eventId: row.id, instrumentId }))).onConflictDoNothing();
      if (mapped.length) await tx.insert(eventFactors).values(mapped).onConflictDoNothing();
      counts.classified++;
    });
  }
  return counts;
}

export async function suggestTags(all = false) {
  if (!llmAvailable()) return { skipped: 1, suggested: 0 };
  const [{ instrumentFactorExposures, holdings }, { tagSystemPrompt, tagUserPrompt }, { TagSuggestion }] = await Promise.all([
    import("@/lib/db/schema"), import("@/lib/llm/prompts/tag"), import("@/lib/llm/schemas"),
  ]);
  const db = getDb();
  const untagged = db.select().from(instruments).where(and(
    isNull(instruments.ownerOrgId), eq(instruments.type, "equity_listed"),
    sql`not exists (select 1 from ${instrumentFactorExposures} as tag where tag.instrument_id = ${instruments.id})`,
    all ? undefined : sql`exists (select 1 from ${holdings} as holding where holding.instrument_id = ${instruments.id})`,
  )).limit(all ? 300 : 30);
  const [universe, factorList] = await Promise.all([untagged, db.select().from(factors)]);
  const indexed = new Map(factorList.map((item) => [item.slug, item.id]));
  const system = tagSystemPrompt(factorList);
  let suggested = 0;
  let failed = 0;
  for (const instrument of universe) {
    try {
      const tags = await generateStructured({ model: models.fast(), system, user: tagUserPrompt(instrument), schema: TagSuggestion, maxTokens: 1500 });
      const rows = (tags?.tags ?? []).slice(0, 5).flatMap((tag) => {
        const factorId = indexed.get(tag.factor_slug);
        return factorId ? [{
          instrumentId: instrument.id, factorId, strength: score(tag.strength), direction: tag.direction,
          confidence: Math.max(0, Math.min(1, tag.confidence)),
          rationale: safeFact(tag.rationale, "Factor association proposed for review."),
        }] : [];
      });
      if (rows.length) suggested += (await db.insert(instrumentFactorExposures).values(rows).onConflictDoNothing().returning()).length;
    } catch { failed++; }
  }
  return { suggested, failed };
}
