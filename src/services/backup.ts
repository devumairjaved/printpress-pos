import { invoke } from "@tauri-apps/api/core";
import { select } from "../db/client";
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

/** Multi-sheet .xlsx with frozen headers, ISO dates and formatted numbers. */
export async function exportExcelBackup(): Promise<string> {
  const sheets = [];
  for (const t of TABLES) {
    sheets.push({
      name: t.table,
      headers: t.cols.map((c) => c.name),
      kinds: t.cols.map((c) => c.kind),
      rows: await readTable(t.table, t.cols),
    });
  }
  sheets.push({
    name: "summary",
    headers: ["Metric", "Value"],
    kinds: ["text", "text"],
    rows: await summaryRows(),
  });

  const path = await invoke<string>("export_excel_backup", { sheets });
  saveSettings({ lastAutoBackup: today(), lastBackupPath: path });
  return path;
}

/** One UTF-8 (BOM) CSV per table inside a timestamped ZIP. Row 1 is always the header. */
export async function exportCsvBackup(): Promise<string> {
  const tables = [];
  for (const t of TABLES) {
    tables.push({
      name: t.table,
      headers: t.cols.map((c) => c.name),
      rows: await readTable(t.table, t.cols),
    });
  }
  return invoke<string>("export_csv_backup", { tables });
}

export function openBackupsFolder(): Promise<void> {
  return invoke<void>("open_backups_folder");
}

/** Runs the daily Excel backup on app close, once per calendar day. */
export async function autoBackupIfNeeded(): Promise<string | null> {
  const s = getSettings();
  if (!s.autoBackupOnClose) return null;
  if (s.lastAutoBackup === today()) return null;
  return exportExcelBackup();
}
