const full = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const two = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

const LAKH = 1e5;
const CRORE = 1e7;

/** ₹12,34,567 (Indian grouping, no decimals). */
export function formatInr(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "-";
  const sign = value < 0 ? "-" : "";
  return `${sign}₹${full.format(Math.abs(value))}`;
}

/** Short form: ₹12.4 L, ₹3.2 Cr, ₹1,250 Cr. Below one lakh shows the full value. */
export function formatInrShort(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "-";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= CRORE) {
    const cr = abs / CRORE;
    return `${sign}₹${cr >= 100 ? full.format(cr) : trim(cr.toFixed(cr >= 10 ? 1 : 2))} Cr`;
  }
  if (abs >= LAKH) {
    const l = abs / LAKH;
    return `${sign}₹${trim(l.toFixed(l >= 10 ? 1 : 2))} L`;
  }
  return `${sign}₹${full.format(abs)}`;
}

/** 11.4% (one decimal by default, trims trailing zero only when digits is 0). */
export function formatPct(value: number | null | undefined, digits = 1): string {
  if (value == null || !Number.isFinite(value)) return "-";
  return `${value.toFixed(digits)}%`;
}

/** Signed percentage for price moves: +2.4%, -1.1%. */
export function formatSignedPct(value: number | null | undefined, digits = 1): string {
  if (value == null || !Number.isFinite(value)) return "-";
  const s = value > 0 ? "+" : "";
  return `${s}${value.toFixed(digits)}%`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "-";
  return two.format(value);
}

function trim(s: string): string {
  return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
}
