import Papa from "papaparse";

/** A public security from the NSE or AMFI lists, keyed by ISIN. */
export type MasterRow = { isin: string; name: string; type: "equity_listed" | "etf" | "mf"; nseSymbol: string | null; amfiCode: string | null };

const ISIN = /^IN[A-Z0-9]{10}$/;

function csv(text: string) {
  return Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true, skipEmptyLines: "greedy", transformHeader: (key) => key.trim().toUpperCase(),
  }).data;
}

/** NSE EQUITY_L.csv: every listed equity on the main board. */
export function parseNseEquities(text: string): MasterRow[] {
  return csv(text).flatMap((row) => {
    const isin = row["ISIN NUMBER"]?.trim().toUpperCase(), name = row["NAME OF COMPANY"]?.trim(), symbol = row.SYMBOL?.trim().toUpperCase();
    return isin && ISIN.test(isin) && name && symbol ? [{ isin, name, type: "equity_listed" as const, nseSymbol: symbol, amfiCode: null }] : [];
  });
}

/** NSE eq_etfseclist.csv: ETF symbols and ISINs. Names here are exchange codes, so AMFI names win when present. */
export function parseNseEtfs(text: string): MasterRow[] {
  return csv(text).flatMap((row) => {
    const isin = row.ISINNUMBER?.trim().toUpperCase(), symbol = row.SYMBOL?.trim().toUpperCase();
    const underlying = row["UNDERLYING ASSET"]?.trim(), security = row.SECURITYNAME?.trim();
    const name = underlying && /\b(ETF|BEES)\b/i.test(underlying) ? underlying : security || underlying;
    return isin && ISIN.test(isin) && symbol && name ? [{ isin, name, type: "etf" as const, nseSymbol: symbol, amfiCode: null }] : [];
  });
}

/**
 * AMFI NAVAll.txt: code;ISIN payout or growth;ISIN reinvestment;scheme name parts...;NAV;date.
 * The first valid ISIN identifies the scheme; header and fund house lines are skipped.
 */
export function parseAmfiSchemes(text: string): MasterRow[] {
  return text.split(/\r?\n/).flatMap((line) => {
    const columns = line.split(";").map((part) => part.trim());
    if (columns.length < 6 || !/^\d+$/.test(columns[0])) return [];
    const isin = [columns[1], columns[2]].map((value) => value.toUpperCase()).find((value) => ISIN.test(value));
    const name = columns.slice(3, -2).filter((part) => part && part !== "-").join(" - ");
    return isin && name ? [{ isin, name, type: "mf" as const, nseSymbol: null, amfiCode: columns[0] }] : [];
  });
}

/** One row per ISIN. ETFs listed on NSE keep their symbol and take the AMFI scheme name when AMFI lists them. */
export function mergeMaster(equities: MasterRow[], etfs: MasterRow[], schemes: MasterRow[]): MasterRow[] {
  const out = new Map<string, MasterRow>();
  for (const row of equities) if (!out.has(row.isin)) out.set(row.isin, row);
  const schemeByIsin = new Map(schemes.map((row) => [row.isin, row]));
  for (const row of etfs) {
    const scheme = schemeByIsin.get(row.isin);
    out.set(row.isin, { ...row, name: scheme?.name ?? row.name, amfiCode: scheme?.amfiCode ?? null });
  }
  for (const row of schemes) if (!out.has(row.isin)) out.set(row.isin, row);
  return [...out.values()];
}
