import { select, selectOne } from "../db/client";
import { round2 } from "../lib/format";

export interface PeriodSummary {
  /** Invoiced sales after discount (orders.net_amount). */
  sales: number;
  /** Cash actually received in the period (order_payments). */
  cashCollected: number;
  /** Udhaar still owed on invoices dated in the period. */
  receivables: number;
  /** Cost of goods sold, from the unit_cost snapshot on each sale. */
  cogs: number;
  grossProfit: number;
  /** Income not tied to an invoice (manual income entries). */
  otherIncome: number;
  expenses: number;
  netProfit: number;
}

export async function periodSummary(from: string, to: string): Promise<PeriodSummary> {
  const [sales, cash, receivables, cogs, other, exp] = await Promise.all([
    selectOne<{ v: number }>(
      "SELECT COALESCE(SUM(net_amount),0) AS v FROM orders WHERE order_date BETWEEN ? AND ?",
      [from, to],
    ),
    selectOne<{ v: number }>(
      "SELECT COALESCE(SUM(amount),0) AS v FROM order_payments WHERE payment_date BETWEEN ? AND ?",
      [from, to],
    ),
    selectOne<{ v: number }>(
      "SELECT COALESCE(SUM(due_amount),0) AS v FROM orders WHERE order_date BETWEEN ? AND ?",
      [from, to],
    ),
    selectOne<{ v: number }>(
      `SELECT COALESCE(SUM(oi.qty * oi.unit_cost),0) AS v
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
       WHERE o.order_date BETWEEN ? AND ?`,
      [from, to],
    ),
    selectOne<{ v: number }>(
      `SELECT COALESCE(SUM(amount),0) AS v FROM transactions
       WHERE type = 'income' AND reference_order_id IS NULL AND transaction_date BETWEEN ? AND ?`,
      [from, to],
    ),
    selectOne<{ v: number }>(
      "SELECT COALESCE(SUM(amount),0) AS v FROM transactions WHERE type = 'expense' AND transaction_date BETWEEN ? AND ?",
      [from, to],
    ),
  ]);

  const s = round2(sales?.v ?? 0);
  const c = round2(cogs?.v ?? 0);
  const gross = round2(s - c);
  const otherIncome = round2(other?.v ?? 0);
  const expenses = round2(exp?.v ?? 0);

  return {
    sales: s,
    cashCollected: round2(cash?.v ?? 0),
    receivables: round2(receivables?.v ?? 0),
    cogs: c,
    grossProfit: gross,
    otherIncome,
    expenses,
    netProfit: round2(gross + otherIncome - expenses),
  };
}

export async function allTimeSummary(): Promise<PeriodSummary> {
  return periodSummary("0001-01-01", "9999-12-31");
}

export function dailySales(from: string, to: string): Promise<{ day: string; total: number }[]> {
  return select<{ day: string; total: number }>(
    `SELECT order_date AS day, ROUND(SUM(net_amount), 2) AS total
     FROM orders WHERE order_date BETWEEN ? AND ?
     GROUP BY order_date ORDER BY order_date`,
    [from, to],
  );
}

export function salesByVariant(from: string, to: string) {
  return select<{
    product_name: string;
    variant_name: string;
    qty: number;
    revenue: number;
    cogs: number;
  }>(
    `SELECT p.name AS product_name, v.variant_name,
            SUM(oi.qty) AS qty,
            ROUND(SUM(oi.subtotal), 2) AS revenue,
            ROUND(SUM(oi.qty * oi.unit_cost), 2) AS cogs
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     JOIN product_variants v ON v.id = oi.variant_id
     JOIN products p ON p.id = v.product_id
     WHERE o.order_date BETWEEN ? AND ?
     GROUP BY oi.variant_id
     ORDER BY revenue DESC`,
    [from, to],
  );
}

export function expensesByCategory(from: string, to: string) {
  return select<{ name: string; total: number }>(
    `SELECT c.name AS name, ROUND(SUM(t.amount), 2) AS total
     FROM transactions t JOIN finance_categories c ON c.id = t.category_id
     WHERE t.type = 'expense' AND t.transaction_date BETWEEN ? AND ?
     GROUP BY c.id ORDER BY total DESC`,
    [from, to],
  );
}

export async function counts(): Promise<{ customers: number; invoices: number; products: number }> {
  const c = await selectOne<{ n: number }>("SELECT COUNT(*) AS n FROM customers");
  const o = await selectOne<{ n: number }>("SELECT COUNT(*) AS n FROM orders");
  const p = await selectOne<{ n: number }>("SELECT COUNT(*) AS n FROM products");
  return { customers: c?.n ?? 0, invoices: o?.n ?? 0, products: p?.n ?? 0 };
}

/** Per-day cash received, for the trend chart. */
export function dailyCash(from: string, to: string): Promise<{ day: string; total: number }[]> {
  return select<{ day: string; total: number }>(
    `SELECT payment_date AS day, ROUND(SUM(amount), 2) AS total
     FROM order_payments WHERE payment_date BETWEEN ? AND ?
     GROUP BY payment_date ORDER BY payment_date`,
    [from, to],
  );
}

/** Per-day cost of goods sold, for the trend chart. */
export function dailyCogs(from: string, to: string): Promise<{ day: string; total: number }[]> {
  return select<{ day: string; total: number }>(
    `SELECT o.order_date AS day, ROUND(SUM(oi.qty * oi.unit_cost), 2) AS total
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.order_date BETWEEN ? AND ?
     GROUP BY o.order_date ORDER BY o.order_date`,
    [from, to],
  );
}

/** Cash received split by payment method (Cash, Bank Transfer, ...). */
export function paymentMethods(from: string, to: string): Promise<{ name: string; total: number }[]> {
  return select<{ name: string; total: number }>(
    `SELECT payment_method AS name, ROUND(SUM(amount), 2) AS total
     FROM order_payments WHERE payment_date BETWEEN ? AND ?
     GROUP BY payment_method ORDER BY total DESC`,
    [from, to],
  );
}
