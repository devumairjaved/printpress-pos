import * as XLSX from "xlsx";
import JSZip from "jszip";
import { flushDb, select } from "../db/client";
import { today } from "../lib/format";
import { getSettings, saveSettings } from "../lib/settings";
import { allTimeSummary } from "./reports";

type Kind = "text" | "money" | "qty";
interface Col {
  name: string;
  kind: Kind;
}

const money = (name: string): Col => ({ name, kind: "money" });
const qty = (name: string): Col => ({ name, kind: "qty" });
const text = (name: string): Col => ({ name, kind: "text" });

/** Every table, its exported columns, and how each column is formatted. */
const TABLES: { table: string; cols: Col[] }[] = [
  {
    table: "customers",
    cols: [text("id"), text("name"), text("phone"), text("company_name"), text("address"), text("notes"), text("created_at")],
  },
  {
    table: "products",
    cols: [text("id"), text("name"), text("category"), text("unit"), text("description"), text("is_active")],
  },
  {
    table: "product_variants",
    cols: [
      text("id"), text("product_id"), text("variant_name"), text("sku"),
      money("cost_price"), money("sale_price"), qty("stock_qty"), qty("low_stock_alert"),
    ],
  },
  {
    table: "stock_movements",
    cols: [text("id"), text("variant_id"), qty("change_qty"), text("reason"), text("notes"), text("created_at")],
  },
  {
    table: "orders",
    cols: [
      text("id"), text("invoice_no"), text("customer_id"), text("order_date"),
      money("total_amount"), money("discount"), money("net_amount"), money("paid_amount"),
      money("due_amount"), text("status"), text("notes"),
    ],
  },
  {
    table: "order_items",
    cols: [text("id"), text("order_id"), text("variant_id"), qty("qty"), money("unit_cost"), money("unit_price"), money("subtotal")],
  },
  {
    table: "order_payments",
    cols: [text("id"), text("order_id"), text("payment_date"), money("amount"), text("payment_method"), text("notes")],
  },
  {
    table: "finance_categories",
    cols: [text("id"), text("name"), text("type")],
  },
  {
    table: "transactions",
    cols: [
      text("id"), text("category_id"), text("type"), money("amount"),
      text("transaction_date"), text("reference_order_id"), text("description"),
    ],
  },
];

async function readTable(table: string, cols: Col[]): Promise<unknown[][]> {
  const list = cols.map((c) => c.name).join(", ");
  const rows = await select<Record<string, unknown>>(`SELECT ${list} FROM ${table} ORDER BY id`);
  return rows.map((r) => cols.map((c) => r[c.name] ?? null));
}

async function summaryRows(): Promise<unknown[][]> {
  const s = await allTimeSummary();
  return [
    ["Total sales (net)", s.sales],
    ["Cash collected", s.cashCollected],
    ["Pending receivables (udhaar)", s.receivables],
    ["Cost of goods sold", s.cogs],
    ["Gross profit", s.grossProfit],
    ["Other income", s.otherIncome],
    ["Total expenses", s.expenses],
    ["Net profit", s.netProfit],
    ["Generated on", today()],
  ];
}

/** Timestamp for file names, e.g. 2026-12-28_153012. */
function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Saves a Blob as a file download in the browser. */
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Multi-sheet .xlsx with bold headers, sized columns and formatted numbers. Downloads the file. */
export async function exportExcelBackup(): Promise<string> {
  await flushDb();
  const wb = XLSX.utils.book_new();
  for (const t of TABLES) {
    const rows = await readTable(t.table, t.cols);
    const ws = XLSX.utils.aoa_to_sheet([t.cols.map((c) => c.name), ...rows]);
    ws["!cols"] = t.cols.map((c) => ({ wch: Math.max(12, c.name.length + 2) }));
    t.cols.forEach((c, ci) => {
      if (c.kind === "text") return;
      const fmt = c.kind === "money" ? "#,##0.00" : "#,##0.###";
      for (let r = 1; r <= rows.length; r++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c: ci })];
        if (cell && typeof cell.v === "number") cell.z = fmt;
      }
    });
    XLSX.utils.book_append_sheet(wb, ws, t.table);
  }
  const summary = XLSX.utils.aoa_to_sheet([["Metric", "Value"], ...(await summaryRows())]);
  summary["!cols"] = [{ wch: 34 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, summary, "summary");

  const name = `PrintPressPOS-backup-${stamp()}.xlsx`;
  XLSX.writeFile(wb, name);
  saveSettings({ lastAutoBackup: today(), lastBackupPath: name });
  return name;
}

/** One UTF-8 (BOM) CSV per table inside a timestamped ZIP. Row 1 is always the header. Downloads the file. */
export async function exportCsvBackup(): Promise<string> {
  await flushDb();
  const zip = new JSZip();
  for (const t of TABLES) {
    const rows = await readTable(t.table, t.cols);
    const lines = [t.cols.map((c) => c.name), ...rows].map((r) =>
      r.map((v) => {
        const s = v === null || v === undefined ? "" : String(v);
        return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      }).join(","),
    );
    zip.file(`${t.table}.csv`, "\uFEFF" + lines.join("\r\n") + "\r\n");
  }
  const name = `PrintPressPOS-csv-${stamp()}.zip`;
  download(await zip.generateAsync({ type: "blob" }), name);
  return name;
}

/** True when the daily backup reminder should show (auto backup is on and nothing was saved today). */
export function backupDue(): boolean {
  const s = getSettings();
  return s.autoBackupOnClose && s.lastAutoBackup !== today();
}
