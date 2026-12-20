/** Money arrives from the API as integer paise. Only format here; never do pricing math on the client. */
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const inrExact = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });
const compactInr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", notation: "compact", maximumFractionDigits: 1 });
const num = new Intl.NumberFormat("en-IN");

export function formatPaise(paise: number | null | undefined, exact = false): string {
  if (paise === null || paise === undefined) return "—";
  return (exact ? inrExact : inr).format(paise / 100);
}

/** ₹1.2L style for chart axes and tight tiles. */
export function formatPaiseCompact(paise: number): string {
  return compactInr.format(paise / 100);
}

export function formatNumber(n: number | null | undefined): string {
  return n === null || n === undefined ? "—" : num.format(n);
}

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const dateTimeFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const monthFmt = new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });

/** Date-only API values are UTC midnight; dates with time are shown in IST. */
export function formatDate(v: string | Date | null | undefined): string {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "—" : dateFmt.format(d);
}

export function formatDateTime(v: string | Date | null | undefined): string {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "—" : dateTimeFmt.format(d);
}

/** "2026-11" → "Nov 26" */
export function formatMonth(period: string): string {
  const d = new Date(`${period}-01T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? period : monthFmt.format(d);
}

export function timeAgo(v: string | Date): string {
  const s = Math.round((Date.now() - new Date(v).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return formatDate(v);
}

/** snake_case / kebab → "Sentence case" for status labels. */
export function humanize(s: string | null | undefined): string {
  if (!s) return "—";
  const t = s.replace(/[_-]+/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Basis points → "18%" */
export function formatBps(bps: number | null | undefined): string {
  if (bps === null || bps === undefined) return "—";
  return `${(bps / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}%`;
}

/** Rupee input → integer paise (for vendor/admin price fields only; the server validates). */
export function rupeesToPaise(v: string | number): number {
  return Math.round(Number(v) * 100);
}
