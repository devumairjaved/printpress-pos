import { useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { X } from "lucide-react";
import { useT } from "../lib/i18n";

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

/* ---------- Buttons ---------- */

type Variant = "primary" | "secondary" | "ghost" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "btn-primary text-primary-fg border-primary shadow-sm hover:opacity-95",
  secondary: "bg-white text-zinc-900 border-zinc-200 hover:bg-zinc-50",
  ghost: "bg-transparent text-zinc-600 border-transparent hover:bg-zinc-100 hover:text-zinc-900",
  danger: "bg-white text-red-600 border-red-200 hover:bg-red-50",
};

export function Button({
  variant = "secondary",
  size = "md",
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" }) {
  return (
    <button
      type="button"
      className={cx(
        "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border font-medium transition",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 disabled:pointer-events-none disabled:opacity-50",
        VARIANTS[variant],
        size === "sm" ? "h-8 px-2.5 text-xs" : "h-9 px-3.5 text-sm",
        className,
      )}
      {...rest}
    />
  );
}

/* ---------- Form controls ---------- */

const CONTROL =
  "w-full rounded-md border border-zinc-200 bg-white text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-primary focus:ring-2 focus:ring-primary/10 disabled:bg-zinc-50 disabled:text-zinc-500";

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx(CONTROL, "h-9 px-3", className)} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx(CONTROL, "h-9 px-2.5", className)} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx(CONTROL, "px-3 py-2", className)} rows={3} {...rest} />;
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cx("flex flex-col gap-1.5", className)}>
      <span className="text-xs font-medium text-zinc-600">{label}</span>
      {children}
      {hint && <span className="text-xs text-zinc-400">{hint}</span>}
    </label>
  );
}

/* ---------- Layout blocks ---------- */

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-zinc-900">{title}</h1>
        {description && <p className="mt-1 text-sm text-zinc-500">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({
  title,
  action,
  children,
  className,
  padded = true,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <section className={cx("rounded-xl border border-zinc-200/70 bg-white shadow-sm", className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-zinc-100 px-4 py-3">
          {title && <h2 className="text-sm font-semibold text-zinc-900">{title}</h2>}
          {action}
        </header>
      )}
      <div className={padded ? "p-4" : ""}>{children}</div>
    </section>
  );
}

export type KpiAccent = "blue" | "emerald" | "amber" | "violet" | "cyan" | "rose";

/** Gradient background per accent. Full class names so Tailwind includes them. */
/** One BoardUI blue for every tile (accent-500 to accent-600). The accent prop is kept for call sites. */
const KPI_ACCENTS: Record<KpiAccent, string> = {
  blue: "bg-gradient-to-br from-blue-500 to-blue-600",
  emerald: "bg-gradient-to-br from-blue-500 to-blue-600",
  amber: "bg-gradient-to-br from-blue-500 to-blue-600",
  violet: "bg-gradient-to-br from-blue-500 to-blue-600",
  cyan: "bg-gradient-to-br from-blue-500 to-blue-600",
  rose: "bg-gradient-to-br from-blue-500 to-blue-600",
};

export function KpiCard({
  label,
  value,
  hint,
  icon,
  accent = "blue",
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: ReactNode;
  accent?: KpiAccent;
  tone?: "default" | "good" | "warn" | "bad";
}) {
  return (
    <div className={cx("rounded-xl p-4 text-white shadow-md", KPI_ACCENTS[accent])}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-white/85">{label}</span>
        {icon && <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/20">{icon}</span>}
      </div>
      <div className="mt-3 text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      {hint && <div className="mt-1 text-xs text-white/75">{hint}</div>}
    </div>
  );
}

const BADGE_TONES = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
  amber: "bg-amber-50 text-amber-700 ring-amber-600/20",
  red: "bg-red-50 text-red-700 ring-red-600/15",
  blue: "bg-blue-50 text-blue-700 ring-blue-600/15",
  zinc: "bg-zinc-100 text-zinc-700 ring-zinc-500/15",
} as const;

export function Badge({ tone = "zinc", children }: { tone?: keyof typeof BADGE_TONES; children: ReactNode }) {
  return (
    <span className={cx("inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset", BADGE_TONES[tone])}>
      {children}
    </span>
  );
}

export function statusTone(status: string): keyof typeof BADGE_TONES {
  if (status === "Paid") return "green";
  if (status === "Partial") return "amber";
  if (status === "Unpaid") return "red";
  return "zinc";
}

export function Tabs<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: string; count?: number }[];
}) {
  return (
    <div className="inline-flex rounded-md border border-zinc-200 bg-zinc-50 p-0.5">
      {items.map((it) => (
        <button
          key={it.value}
          type="button"
          onClick={() => onChange(it.value)}
          className={cx(
            "flex items-center gap-2 rounded px-3 py-1.5 text-sm font-medium transition",
            value === it.value ? "bg-white text-zinc-900 shadow-sm ring-1 ring-zinc-200" : "text-zinc-500 hover:text-zinc-900",
          )}
        >
          {it.label}
          {typeof it.count === "number" && (
            <span className="rounded bg-zinc-100 px-1.5 text-xs text-zinc-600">{it.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  align?: "left" | "right" | "center";
  className?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  empty = "Nothing here yet.",
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  onRowClick?: (row: T) => void;
  empty?: string;
}) {
  const alignClass = (a?: string) => (a === "right" ? "text-end" : a === "center" ? "text-center" : "text-start");
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-zinc-200 bg-zinc-50/60">
            {columns.map((c, i) => (
              <th
                key={`${c.header}-${i}`}
                className={cx("whitespace-nowrap px-4 py-2.5 text-xs font-medium text-zinc-500", alignClass(c.align))}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="px-4 py-10 text-center text-sm text-zinc-400">
                {empty}
              </td>
            </tr>
          )}
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cx("border-b border-zinc-100 last:border-0", onRowClick && "cursor-pointer hover:bg-zinc-50")}
            >
              {columns.map((c, i) => (
                <td key={`${c.header}-${i}`} className={cx("px-4 py-2.5 text-zinc-700", alignClass(c.align), c.className)}>
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- Dialog ---------- */

export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  width = "max-w-lg",
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  const t = useT();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx("flex max-h-[90vh] w-full flex-col rounded-xl border border-zinc-200 bg-white shadow-xl", width)}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b border-zinc-100 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-zinc-900">{title}</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900" aria-label={t("Close")}>
            <X size={16} />
          </button>
        </header>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-zinc-100 px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-zinc-300 px-4 py-10 text-center text-sm text-zinc-400">{children}</div>;
}
