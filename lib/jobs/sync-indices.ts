import Papa from "papaparse";
import { unzipSync, strFromU8 } from "fflate";
import { inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { instrumentConstituents, instruments } from "@/lib/db/schema";
import { ensureNodes, instrumentsByIsin, refreshEstimates, writeIndexNode } from "@/lib/db/queries/estimates";
import { INDICES, type IndexKey } from "@/lib/engine/estimate";
import { addDaysIso, istDateString } from "@/lib/format/dates";
import { fetchSource } from "@/lib/ingestion/normalize";

// NSE archives are static files; a browser style agent and a pause between files keep us a polite, infrequent client.
const HEADERS = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36" };
const PAUSE_MS = 600;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type IndexMember = { isin: string; symbol: string; industry: string | null };

/** ind_<index>list.csv: Company Name, Industry, Symbol, Series, ISIN Code. */
export function parseIndexList(text: string): IndexMember[] {
  return Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), { header: true, skipEmptyLines: "greedy", transformHeader: (key) => key.trim() }).data
    .flatMap((row) => {
      const isin = row["ISIN Code"]?.trim().toUpperCase(), symbol = row.Symbol?.trim().toUpperCase();
      return isin && symbol ? [{ isin, symbol, industry: row.Industry?.trim() || null }] : [];
    });
}

/** mcap<ddmmyyyy>.csv inside the daily PR zip: market cap in rupees by symbol (full, not free float). */
export function parseMarketCaps(text: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const row of Papa.parse<string[]>(text, { skipEmptyLines: "greedy" }).data.slice(1)) {
    const symbol = row[1]?.trim().toUpperCase(), cap = Number(row[9]?.trim());
    if (symbol && Number.isFinite(cap) && cap > 0) out.set(symbol, Math.max(out.get(symbol) ?? 0, cap));
  }
  return out;
}

/** Market cap weights, or equal weights for equal weight indices. Members without a cap are dropped. */
export function indexWeights(members: IndexMember[], caps: Map<string, number>, equalWeight: boolean) {
  if (equalWeight) return members.map((member) => ({ isin: member.isin, weightPct: 100 / members.length }));
  const capped = members.flatMap((member) => caps.has(member.symbol) ? [{ isin: member.isin, cap: caps.get(member.symbol)! }] : []);
  const total = capped.reduce((sum, row) => sum + row.cap, 0);
  return total ? capped.map((row) => ({ isin: row.isin, weightPct: (row.cap / total) * 100 })) : [];
}

const ddmmyy = (iso: string) => `${iso.slice(8, 10)}${iso.slice(5, 7)}${iso.slice(2, 4)}`;

/** Latest trading day's market caps, walking back over weekends and holidays. */
async function latestMarketCaps() {
  for (let back = 0; back <= 7; back++) {
    const day = addDaysIso(istDateString(), -back);
    try {
      const response = await fetchSource(`https://nsearchives.nseindia.com/archives/equities/bhavcopy/pr/PR${ddmmyy(day)}.zip`, "NSE market caps", HEADERS);
      const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
      const name = Object.keys(files).find((file) => /^mcap\d{8}\.csv$/i.test(file));
      if (name) return { asOf: day, caps: parseMarketCaps(strFromU8(files[name])) };
    } catch { /* Not a trading day yet, or not published: try the day before. */ }
    await sleep(PAUSE_MS);
  }
  return null;
}

/**
 * Weekly: NSE index constituents weighted by market cap, the stock sectors those lists carry,
 * then fresh estimates for held funds. A failed file keeps that index's previous weights.
 */
export async function syncIndices() {
  const db = getDb();
  const market = await latestMarketCaps();
  const nodes = await ensureNodes(db);
  const files = new Map<string, IndexMember[]>();
  const failures: string[] = [];
  const nodeIds = [...nodes.values()];
  const populated = new Set((await db.selectDistinct({ id: instrumentConstituents.parentInstrumentId }).from(instrumentConstituents)
    .where(inArray(instrumentConstituents.parentInstrumentId, nodeIds))).map((row) => row.id));
  let updated = 0;
  for (const [key, index] of Object.entries(INDICES) as [IndexKey, (typeof INDICES)[IndexKey]][]) {
    let members = files.get(index.file);
    if (!members) {
      try {
        members = parseIndexList(await (await fetchSource(`https://nsearchives.nseindia.com/content/indices/${index.file}.csv`, `NSE ${index.name}`, HEADERS)).text());
        files.set(index.file, members);
      } catch { failures.push(key); continue; } finally { await sleep(PAUSE_MS); }
    }
    if (!members.length) { failures.push(key); continue; }
    const equal = "equalWeight" in index && index.equalWeight;
    // Without market caps, only an index that has never been filled gets temporary equal weights.
    const node = nodes.get(`index:${key}`)!;
    if (!market && !equal && populated.has(node)) continue;
    const weights = indexWeights(members, market?.caps ?? new Map(), equal || !market);
    const byIsin = await instrumentsByIsin(db, weights.map((row) => row.isin));
    const mapped = weights.flatMap((row) => byIsin.has(row.isin) ? [{ instrumentId: byIsin.get(row.isin)!.id, weightPct: row.weightPct }] : []);
    const covered = mapped.reduce((sum, row) => sum + row.weightPct, 0);
    const scaled = covered ? mapped.map((row) => ({ ...row, weightPct: (row.weightPct * 100) / covered })) : [];
    if (await writeIndexNode(db, node, market?.asOf ?? istDateString(), scaled)) updated++;
  }
  // Sectors for stocks outside the original seed, from the broadest list that downloaded.
  let sectors = 0;
  const broad = (files.get(INDICES.totalmarket.file) ?? files.get(INDICES.nifty500.file) ?? []).filter((member) => member.industry);
  if (broad.length) {
    const result = await db.execute(sql`update ${instruments} set sector = v.industry
      from jsonb_to_recordset(${JSON.stringify(broad.map(({ isin, industry }) => ({ isin, industry })))}::jsonb) as v(isin text, industry text)
      where ${instruments.isin} = v.isin and ${instruments.sector} is null and ${instruments.ownerOrgId} is null returning ${instruments.id}`);
    sectors = [...result].length;
  }
  const estimates = await refreshEstimates();
  return { indices: updated, failures: failures.length, failed: failures.join(", ") || undefined, marketCapsAsOf: market?.asOf ?? null, sectors, ...estimates };
}

