const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar date as YYYY-MM-DD. */
export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function today(): string {
  return ymd(new Date());
}

/** Local date-time as YYYY-MM-DD HH:MM:SS. */
export function nowStamp(): string {
  const d = new Date();
  return `${ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export type Preset = "week" | "month" | "year" | "custom";

export interface DateRange {
  from: string;
  to: string;
}

/** Weekly = last 7 days including today. Monthly = this calendar month. Yearly = this year. */
export function presetRange(p: Exclude<Preset, "custom">): DateRange {
  const now = new Date();
  const to = ymd(now);
  if (p === "week") {
    const s = new Date(now);
    s.setDate(s.getDate() - 6);
    return { from: ymd(s), to };
  }
  if (p === "month") {
    return { from: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`, to };
  }
  return { from: `${now.getFullYear()}-01-01`, to };
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function sum(values: number[]): number {
  return round2(values.reduce((a, b) => a + b, 0));
}

export function money(n: number, currency = "Rs"): string {
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(round2(n));
  return `${currency} ${formatted}`;
}

export function qty(n: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 }).format(n);
}

/** Formats YYYY-MM-DD as "24 Dec 2026". */
export function prettyDate(s: string): string {
  const [y, m, d] = s.split("-").map(Number);
  if (!y || !m || !d) return s;
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function prettyDateTime(s: string): string {
  const d = new Date(s.replace(" ", "T"));
  if (isNaN(d.getTime())) return s;
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function num(v: string | number): number {
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : 0;
}

/** Every date from `from` to `to` (inclusive) as YYYY-MM-DD, so charts show empty days too. */
export function daysBetween(from: string, to: string): string[] {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  const cur = new Date(fy, fm - 1, fd);
  const end = new Date(ty, tm - 1, td);
  const out: string[] = [];
  while (cur <= end && out.length < 800) {
    out.push(ymd(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

/** Short label for a chart axis: "24 Dec". */
export function shortDay(s: string): string {
  const [y, m, d] = s.split("-").map(Number);
  if (!y || !m || !d) return s;
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}
