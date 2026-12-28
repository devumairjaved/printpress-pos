import type { CSSProperties } from "react";

/* Charts are drawn with plain SVG/HTML (no extra library). They are always
   left-to-right so axes and bars read the same in every language. */

export const PALETTE = ["var(--primary)", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#64748b", "#ec4899"];

const compact = (n: number) =>
  new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);

export interface LineSeries {
  name: string;
  color: string;
  values: number[];
}

/** Multi-series line chart over a list of x-axis labels. */
export function LineChart({
  labels,
  series,
  format,
  height = 240,
}: {
  labels: string[];
  series: LineSeries[];
  format: (n: number) => string;
  height?: number;
}) {
  if (labels.length === 0) return null;
  const W = 640;
  const H = height;
  const padL = 52;
  const padR = 12;
  const padT = 12;
  const padB = 26;
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const x = (i: number) => (labels.length === 1 ? padL + innerW / 2 : padL + (i * innerW) / (labels.length - 1));
  const y = (v: number) => padT + innerH * (1 - v / max);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const step = Math.max(1, Math.ceil(labels.length / 8));

  return (
    <div dir="ltr" className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img">
        {ticks.map((tv) => (
          <g key={tv}>
            <line x1={padL} x2={W - padR} y1={y(tv)} y2={y(tv)} stroke="#e4e4e7" strokeWidth="1" />
            <text x={padL - 6} y={y(tv) + 4} textAnchor="end" fontSize="11" fill="#71717a">
              {compact(tv)}
            </text>
          </g>
        ))}
        {labels.map((l, i) =>
          i % step === 0 ? (
            <text key={`${l}-${i}`} x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill="#71717a">
              {l}
            </text>
          ) : null,
        )}
        {series.map((s) => (
          <g key={s.name}>
            <polyline
              fill="none"
              strokeWidth="2.5"
              strokeLinejoin="round"
              style={{ stroke: s.color }}
              points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
            />
            {s.values.map((v, i) => (
              <circle key={i} cx={x(i)} cy={y(v)} r="3" style={{ fill: s.color }}>
                <title>{`${s.name} · ${labels[i]}: ${format(v)}`}</title>
              </circle>
            ))}
          </g>
        ))}
      </svg>
      <Legend items={series.map((s) => ({ label: s.name, color: s.color }))} />
    </div>
  );
}

/** Vertical bars with one bar per item (for a few totals, e.g. sales, cost, profit). */
export function BarChart({
  items,
  format,
  height = 240,
}: {
  items: { label: string; value: number; color?: string }[];
  format: (n: number) => string;
  height?: number;
}) {
  if (items.length === 0) return null;
  const W = 640;
  const H = height;
  const padT = 16;
  const padB = 30;
  const max = Math.max(1, ...items.map((i) => Math.abs(i.value)));
  const slot = W / items.length;
  const barW = Math.min(90, slot * 0.5);
  const innerH = H - padT - padB;

  return (
    <div dir="ltr" className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img">
        <line x1="0" x2={W} y1={H - padB} y2={H - padB} stroke="#d4d4d8" />
        {items.map((it, i) => {
          const h = (Math.abs(it.value) / max) * innerH;
          const cx = slot * i + slot / 2;
          return (
            <g key={it.label}>
              <rect
                x={cx - barW / 2}
                y={H - padB - h}
                width={barW}
                height={Math.max(2, h)}
                rx="4"
                style={{ fill: it.color ?? PALETTE[i % PALETTE.length] }}
              >
                <title>{`${it.label}: ${format(it.value)}`}</title>
              </rect>
              <text x={cx} y={H - padB - h - 6} textAnchor="middle" fontSize="12" fontWeight="600" fill="#18181b">
                {compact(it.value)}
              </text>
              <text x={cx} y={H - 8} textAnchor="middle" fontSize="12" fill="#52525b">
                {it.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Horizontal bars as HTML rows: good for product names, which are long. */
export function HBarChart({
  items,
  format,
}: {
  items: { label: string; sub?: string; value: number }[];
  format: (n: number) => string;
}) {
  if (items.length === 0) return null;
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div dir="ltr" className="space-y-3">
      {items.map((it, i) => (
        <div key={`${it.label}-${i}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">
              <span className="font-medium text-zinc-900">{it.label}</span>
              {it.sub && <span className="ms-1.5 text-xs text-zinc-500">{it.sub}</span>}
            </span>
            <span className="shrink-0 tabular-nums text-zinc-700">{format(it.value)}</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-zinc-100">
            <div
              className="h-2.5 rounded-full transition-all"
              style={{ width: `${(it.value / max) * 100}%`, background: PALETTE[i % PALETTE.length] } as CSSProperties}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Donut chart with a legend showing each share. */
export function DonutChart({
  slices,
  format,
  centerLabel,
}: {
  slices: { label: string; value: number }[];
  format: (n: number) => string;
  centerLabel?: string;
}) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  if (total <= 0) return null;
  const R = 62;
  const C = 2 * Math.PI * R;
  let offset = 0;

  return (
    <div dir="ltr" className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 160 160" className="h-40 w-40 shrink-0" role="img">
        <circle cx="80" cy="80" r={R} fill="none" stroke="#f4f4f5" strokeWidth="22" />
        {slices.map((s, i) => {
          const len = (s.value / total) * C;
          const el = (
            <circle
              key={s.label}
              cx="80"
              cy="80"
              r={R}
              fill="none"
              strokeWidth="22"
              strokeDasharray={`${len} ${C - len}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 80 80)"
              style={{ stroke: PALETTE[i % PALETTE.length] }}
            >
              <title>{`${s.label}: ${format(s.value)}`}</title>
            </circle>
          );
          offset += len;
          return el;
        })}
        {centerLabel && (
          <text x="80" y="84" textAnchor="middle" fontSize="12" fill="#52525b">
            {centerLabel}
          </text>
        )}
      </svg>
      <ul className="min-w-0 flex-1 space-y-2 text-sm">
        {slices.map((s, i) => (
          <li key={s.label} className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} />
              <span className="truncate text-zinc-700">{s.label}</span>
            </span>
            <span className="shrink-0 tabular-nums text-zinc-900">
              {format(s.value)} <span className="text-xs text-zinc-400">{Math.round((s.value / total) * 100)}%</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-4 text-xs text-zinc-600">
      {items.map((it) => (
        <span key={it.label} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: it.color }} />
          {it.label}
        </span>
      ))}
    </div>
  );
}
