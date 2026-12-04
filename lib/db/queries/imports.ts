import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb, withUser, type Tx } from "@/lib/db/client";
import { clients, holdings, instrumentConstituents, instruments, portfolios } from "@/lib/db/schema";
import { istDateString } from "@/lib/format/dates";
import { mapInstrument, visibleInstrument } from "@/lib/imports/mapping";
import type { Broker, ImportRow } from "@/lib/imports/csv";
import type { z } from "zod";
import type { constituentInput } from "@/lib/imports/constituents";

type Scope = { user: { id: string }; org: { id: string; type: string } };

export async function importTargets(scope: Scope) {
  return withUser(scope.user.id, async (tx) => {
    const [people, parents] = await Promise.all([
      tx.query.clients.findMany({ where: eq(clients.orgId, scope.org.id), orderBy: clients.name }),
      tx.query.instruments.findMany({ where: and(eq(instruments.ownerOrgId, scope.org.id), inArray(instruments.type, ["pms_strategy", "aif", "mf"])), orderBy: instruments.name }),
    ]);
    return { people, parents };
  });
}

export const privateInstrumentKey = (name: string, kind: string) => `${kind}\u0000${name.trim().toLowerCase()}`;

/**
 * Finds or creates the workspace's private instruments for template rows that are not in the
 * shared master (cash, bonds, unlisted, PMS, AIF, or a listed name the user chose to keep private).
 * Instruments are writable only by the table owner, so this runs on the raw connection and must
 * be called only after requireWorkspace() verified membership of scope.org.
 */
type PrivateItem = { name: string; kind: typeof instruments.$inferInsert.type; sector?: string };

export async function ensurePrivateInstruments(scope: Scope, items: PrivateItem[]) {
  if (!items.length) return new Map<string, string>();
  return getDb().transaction((tx) => ensurePrivate(tx, scope.org.id, items));
}

/** Raw connection transaction only (instruments are not writable by the authenticated role). Exported for tests. */
export async function ensurePrivate(tx: Tx, orgId: string, items: PrivateItem[]) {
  const wanted = new Map(items.map((item) => [privateInstrumentKey(item.name, item.kind), item]));
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${orgId}, 3))`);
  const owned = await tx.select({ id: instruments.id, name: instruments.name, type: instruments.type }).from(instruments)
    .where(and(eq(instruments.ownerOrgId, orgId), inArray(sql`lower(${instruments.name})`, [...wanted.values()].map((item) => item.name.trim().toLowerCase()))));
  const ids = new Map<string, string>();
  for (const row of owned) {
    const key = privateInstrumentKey(row.name, row.type);
    if (wanted.has(key) && !ids.has(key)) ids.set(key, row.id);
  }
  const missing = [...wanted].filter(([key]) => !ids.has(key));
  if (missing.length) {
    const created = await tx.insert(instruments).values(missing.map(([, item]) => ({
      name: item.name.trim(), type: item.kind, sector: item.sector || null, ownerOrgId: orgId,
    }))).returning({ id: instruments.id, name: instruments.name, type: instruments.type });
    for (const row of created) ids.set(privateInstrumentKey(row.name, row.type), row.id);
  }
  return ids;
}

function portfolioName(source: Broker, row: ImportRow) {
  if (source === "CAS") return "CAS statement";
  if (source === "Template") return row.account ?? "Holdings";
  return `${source} holdings CSV`;
}

export async function writeHoldingsCsv(scope: Scope, source: Broker, rows: (ImportRow & { instrumentId: string })[]) {
  return withUser(scope.user.id, (tx) => writeHoldings(tx, scope, source, rows));
}

/** Runs inside a user scoped transaction so RLS checks every write. Exported for tests. */
export async function writeHoldings(tx: Tx, scope: Scope, source: Broker, rows: (ImportRow & { instrumentId: string })[]) {
  const orgId = scope.org.id;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${orgId}, 3))`);
  const ids = [...new Set(rows.map((row) => row.instrumentId))];
  const matches = await tx.select({ id: instruments.id }).from(instruments).where(and(inArray(instruments.id, ids), visibleInstrument(orgId)));
  if (matches.length !== ids.length) return false;
  const today = istDateString();
  const dated = source === "CAS" || source === "Template";
  const individual = scope.org.type === "individual";
  const people = await tx.query.clients.findMany({ where: eq(clients.orgId, orgId) });
  const initialClient = people.length === 1 ? people[0] : undefined;
  const peopleByName = new Map(people.map((client) => [client.name.toLowerCase(), client]));
  const group = Map.groupBy(rows, (row) => individual || !row.client ? initialClient?.name.toLowerCase() ?? "" : row.client.toLowerCase());
  if (group.has("")) return false;
  const portfolioSource = source === "CAS" ? "cas" : "broker_csv";
  for (const [key, clientRows] of group) {
    const existing = peopleByName.get(key);
    const [person] = existing ? [existing] : await tx.insert(clients).values({ orgId, name: clientRows[0].client }).returning();
    // One snapshot per account (template) or per broker file; only snapshots present in this file are replaced.
    for (const [name, positions] of Map.groupBy(clientRows, (row) => portfolioName(source, row))) {
      const statementDate = dated ? positions.flatMap((row) => row.asOf ? [row.asOf] : []).sort().at(-1) ?? today : today;
      const [old] = await tx.select({ id: portfolios.id }).from(portfolios).where(and(
        eq(portfolios.orgId, orgId), eq(portfolios.clientId, person.id), eq(portfolios.source, portfolioSource), eq(portfolios.name, name),
      )).limit(1);
      const [portfolio] = old ? [old] : await tx.insert(portfolios).values({
        orgId, clientId: person.id, name, source: portfolioSource, asOf: statementDate,
      }).returning({ id: portfolios.id });
      if (old) {
        await tx.update(portfolios).set({ asOf: statementDate }).where(and(eq(portfolios.id, old.id), eq(portfolios.orgId, orgId)));
        await tx.delete(holdings).where(and(eq(holdings.portfolioId, old.id), eq(holdings.orgId, orgId)));
      }
      await tx.insert(holdings).values(positions.map((row) => ({
        orgId, portfolioId: portfolio.id, instrumentId: row.instrumentId, quantity: row.quantity, avgCost: row.avgCost,
        valueInr: row.valueInr, asOf: dated ? row.asOf ?? statementDate : today, acquiredOn: row.acquiredOn,
      })));
    }
  }
  return true;
}

async function writeConstituents(tx: Tx, orgId: string, parentInstrumentId: string, asOf: string, rows: z.infer<typeof constituentInput>[]) {
  const mapped = new Map<string, number>();
  for (const item of rows) {
    const child = await mapInstrument(tx, orgId, item.isin ?? item.name);
    if (!child || child.id === parentInstrumentId) throw new Error(`Could not map constituent "${item.name}". Use a listed symbol or ISIN.`);
    mapped.set(child.id, (mapped.get(child.id) ?? 0) + item.weight_pct);
  }
  await tx.delete(instrumentConstituents).where(and(eq(instrumentConstituents.parentInstrumentId, parentInstrumentId), eq(instrumentConstituents.asOf, asOf)));
  if (mapped.size) await tx.insert(instrumentConstituents).values([...mapped].map(([childInstrumentId, weightPct]) => ({
    parentInstrumentId, childInstrumentId, weightPct, asOf, source: "manual" as const,
  })));
}

export async function saveManualPosition(scope: Scope, input: {
  clientId?: string; clientName?: string; existing?: string; name: string; type: typeof instruments.$inferInsert.type;
  valueInr: number | null; qty: number | null; avgCost: number | null; asOf: string; acquiredOn: string | null;
  route: typeof holdings.$inferInsert.nriRoute; account: typeof holdings.$inferInsert.fundingAccount;
  constituentRows: z.infer<typeof constituentInput>[];
}) {
  // Private instruments are created only here, after verifying workspace membership.
  const orgId = scope.org.id;
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${orgId}, 3))`);
    let existing = input.existing ? await tx.query.instruments.findFirst({
      where: and(eq(instruments.id, input.existing), eq(instruments.ownerOrgId, orgId)),
    }) : undefined;
    if (input.existing && !existing) throw new Error("That instrument is unavailable.");
    if (existing) {
      if (!input.constituentRows.length) throw new Error("Paste at least one constituent for the selected instrument.");
      await writeConstituents(tx, orgId, existing.id, input.asOf, input.constituentRows);
      return existing.id;
    }

    const people = await tx.query.clients.findMany({ where: eq(clients.orgId, orgId) });
    let person = scope.org.type === "individual" ? people[0] : people.find((client) => client.id === input.clientId);
    if (!person && input.clientName && scope.org.type !== "individual") {
      const name = input.clientName;
      person = people.find((client) => client.name.toLowerCase() === name.toLowerCase());
      if (!person) [person] = await tx.insert(clients).values({ orgId, name }).returning();
    }
    if (!person) throw new Error("Choose a client or enter a new client name.");

    const publicMatch = await mapInstrument(tx, orgId, input.name);
    existing = publicMatch ? await tx.query.instruments.findFirst({ where: and(eq(instruments.id, publicMatch.id), eq(instruments.type, input.type)) }) : undefined;
    if (existing && input.constituentRows.length && existing.ownerOrgId !== orgId) {
      throw new Error("Use a distinct name for a private instrument with your own constituents.");
    }
    const [instrument] = existing ? [existing] : await tx.insert(instruments).values({
      name: input.name, type: input.type, ownerOrgId: orgId,
    }).returning();
    if (input.constituentRows.length) await writeConstituents(tx, orgId, instrument.id, input.asOf, input.constituentRows);
    const source = input.type === "pms_strategy" ? "pms_statement" : input.type === "aif" ? "aif_statement" : "manual";
    const [portfolio] = await tx.insert(portfolios).values({ orgId, clientId: person.id, source, name: "Manual position", asOf: input.asOf }).returning();
    await tx.insert(holdings).values({
      orgId, portfolioId: portfolio.id, instrumentId: instrument.id, valueInr: input.valueInr,
      quantity: input.qty, avgCost: input.avgCost, asOf: input.asOf, acquiredOn: input.acquiredOn,
      nriRoute: person.residency === "resident" ? null : input.route,
      fundingAccount: person.residency === "resident" ? null : input.account,
    });
    return instrument.id;
  });
}
