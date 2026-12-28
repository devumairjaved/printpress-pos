import { select, selectOne, runBatch, type Stmt } from "../db/client";
import type { Order, OrderItem, OrderStatus, Payment, Variant } from "../db/types";
import { nowStamp, round2, sum } from "../lib/format";
import { t } from "../lib/i18n";
import type { CustomerInput } from "./customers";

export const PAYMENT_METHODS = ["Cash", "Bank Transfer", "Card", "Cheque", "Other"] as const;
const SALES_CATEGORY = "(SELECT id FROM finance_categories WHERE name = 'Sales Receipts' AND type = 'income')";

export interface OrderLineInput {
  variant_id: number;
  qty: number;
  unit_price: number;
}

export interface NewOrderInput {
  /** Saved customer, or null for a walk-in / new customer. */
  customerId: number | null;
  /** Used when customerId is null and a name is given: saved as a customer in the same transaction. */
  newCustomer?: CustomerInput;
  lines: OrderLineInput[];
  discount: number;
  paidNow: number;
  paymentMethod: string;
  orderDate: string;
  notes?: string;
}

/**
 * Creates the invoice, its items, the stock decrement, the stock log and (if any
 * cash was received) the payment and finance transaction, all in one SQLite
 * transaction. Returns the new order id.
 */
export async function createOrder(input: NewOrderInput): Promise<number> {
  if (!input.lines.length) throw new Error(t("Add at least one product to the order"));
  for (const l of input.lines) {
    if (!(l.qty > 0)) throw new Error(t("Quantity must be greater than zero"));
    if (l.unit_price < 0) throw new Error(t("Price cannot be negative"));
  }

  // Load the variants used, for the cost snapshot and the stock check.
  const ids = [...new Set(input.lines.map((l) => l.variant_id))];
  const marks = ids.map(() => "?").join(",");
  const variants = await select<Variant>(
    `SELECT v.*, p.name AS product_name FROM product_variants v
     JOIN products p ON p.id = v.product_id
     WHERE v.id IN (${marks})`,
    ids,
  );
  const byId = new Map(variants.map((v) => [v.id, v]));

  const needed = new Map<number, number>();
  for (const l of input.lines) {
    if (!byId.has(l.variant_id)) throw new Error(t("A product in this order no longer exists"));
    needed.set(l.variant_id, (needed.get(l.variant_id) ?? 0) + l.qty);
  }
  for (const [vid, q] of needed) {
    const v = byId.get(vid)!;
    if (q > v.stock_qty) {
      throw new Error(t("Not enough stock for {product} - {variant}: only {stock} available", { product: v.product_name ?? "", variant: v.variant_name, stock: v.stock_qty }));
    }
  }

  const total = sum(input.lines.map((l) => l.qty * l.unit_price));
  const discount = round2(Math.max(0, input.discount || 0));
  if (discount > total) throw new Error(t("Discount cannot be more than the total"));
  const net = round2(total - discount);
  const paid = round2(Math.min(Math.max(0, input.paidNow || 0), net));
  const due = round2(net - paid);
  const status: OrderStatus = due <= 0 ? "Paid" : paid > 0 ? "Partial" : "Unpaid";
  const now = nowStamp();

  const statements: Stmt[] = [];

  // Customer: an existing id, or a new customer created in this same transaction.
  let customerExpr = "NULL";
  let customerParams: unknown[] = [];
  if (input.customerId) {
    customerExpr = "?";
    customerParams = [input.customerId];
  } else if (input.newCustomer?.name?.trim()) {
    const c = input.newCustomer;
    statements.push({
      sql: "INSERT INTO customers (name, phone, company_name, address, notes) VALUES (?, ?, ?, ?, ?)",
      params: [
        c.name.trim(),
        c.phone?.trim() || null,
        c.company_name?.trim() || null,
        c.address?.trim() || null,
        c.notes?.trim() || null,
      ],
    });
    customerExpr = "(SELECT MAX(id) FROM customers)";
  }

  const orderIndex = statements.length;
  statements.push({
    sql: `INSERT INTO orders (customer_id, order_date, total_amount, discount, net_amount, paid_amount, due_amount, status, notes, created_at)
          VALUES (${customerExpr}, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      ...customerParams,
      input.orderDate,
      total,
      discount,
      net,
      paid,
      due,
      status,
      input.notes?.trim() || null,
      now,
    ],
  });
  statements.push({
    sql: "UPDATE orders SET invoice_no = 'INV-' || printf('%05d', id) WHERE id = (SELECT MAX(id) FROM orders)",
  });

  for (const l of input.lines) {
    const v = byId.get(l.variant_id)!;
    const subtotal = round2(l.qty * l.unit_price);
    statements.push({
      sql: `INSERT INTO order_items (order_id, variant_id, qty, unit_cost, unit_price, subtotal)
            VALUES ((SELECT MAX(id) FROM orders), ?, ?, ?, ?, ?)`,
      params: [l.variant_id, l.qty, v.cost_price, l.unit_price, subtotal],
    });
    statements.push({
      sql: "UPDATE product_variants SET stock_qty = ROUND(stock_qty - ?, 3) WHERE id = ?",
      params: [l.qty, l.variant_id],
    });
    statements.push({
      sql: `INSERT INTO stock_movements (variant_id, change_qty, reason, notes, created_at)
            VALUES (?, ?, 'Sale', (SELECT 'Sold on ' || invoice_no FROM orders WHERE id = (SELECT MAX(id) FROM orders)), ?)`,
      params: [l.variant_id, -l.qty, now],
    });
  }

  if (paid > 0) {
    statements.push({
      sql: `INSERT INTO order_payments (order_id, payment_date, amount, payment_method, notes)
            VALUES ((SELECT MAX(id) FROM orders), ?, ?, ?, 'Received with order')`,
      params: [input.orderDate, paid, input.paymentMethod || "Cash"],
    });
    statements.push({
      sql: `INSERT INTO transactions (category_id, type, amount, transaction_date, reference_order_id, description)
            VALUES (${SALES_CATEGORY}, 'income', ?, ?, (SELECT MAX(id) FROM orders),
                    (SELECT 'Payment for ' || invoice_no FROM orders WHERE id = (SELECT MAX(id) FROM orders)))`,
      params: [paid, input.orderDate],
    });
  }

  const result = await runBatch(statements);
  return result[orderIndex];
}

/** Adds a later payment against an existing invoice. */
export async function addPayment(
  orderId: number,
  input: { amount: number; method: string; date: string; notes?: string },
): Promise<void> {
  const order = await selectOne<{ due_amount: number; invoice_no: string | null }>(
    "SELECT due_amount, invoice_no FROM orders WHERE id = ?",
    [orderId],
  );
  if (!order) throw new Error(t("Invoice not found"));
  const amount = round2(input.amount);
  if (!(amount > 0)) throw new Error(t("Enter an amount greater than zero"));
  if (amount > round2(order.due_amount)) {
    throw new Error(t("Amount is more than the balance due ({due})", { due: round2(order.due_amount).toFixed(2) }));
  }

  await runBatch([
    {
      sql: `INSERT INTO order_payments (order_id, payment_date, amount, payment_method, notes)
            VALUES (?, ?, ?, ?, ?)`,
      params: [orderId, input.date, amount, input.method || "Cash", input.notes?.trim() || null],
    },
    {
      sql: `UPDATE orders
            SET paid_amount = ROUND(paid_amount + ?, 2),
                due_amount = ROUND(net_amount - (paid_amount + ?), 2),
                status = CASE WHEN ROUND(net_amount - (paid_amount + ?), 2) <= 0 THEN 'Paid' ELSE 'Partial' END
            WHERE id = ?`,
      params: [amount, amount, amount, orderId],
    },
    {
      sql: `INSERT INTO transactions (category_id, type, amount, transaction_date, reference_order_id, description)
            VALUES (${SALES_CATEGORY}, 'income', ?, ?, ?, ?)`,
      params: [amount, input.date, orderId, `Payment for ${order.invoice_no ?? `order ${orderId}`}`],
    },
  ]);
}

export interface OrderFilter {
  from: string;
  to: string;
  status?: OrderStatus | "";
  search?: string;
}

export function listOrders(f: OrderFilter): Promise<Order[]> {
  const params: unknown[] = [f.from, f.to];
  let extra = "";
  if (f.status) {
    extra += " AND o.status = ?";
    params.push(f.status);
  }
  if (f.search && f.search.trim()) {
    extra += " AND (o.invoice_no LIKE ? OR c.name LIKE ? OR c.phone LIKE ?)";
    const t = `%${f.search.trim()}%`;
    params.push(t, t, t);
  }
  return select<Order>(
    `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone
     FROM orders o
     LEFT JOIN customers c ON c.id = o.customer_id
     WHERE o.order_date BETWEEN ? AND ?${extra}
     ORDER BY o.order_date DESC, o.id DESC`,
    params,
  );
}

export interface OrderDetail {
  order: Order;
  items: OrderItem[];
  payments: Payment[];
}

export async function getOrder(id: number): Promise<OrderDetail | null> {
  const order = await selectOne<Order>(
    `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone
     FROM orders o LEFT JOIN customers c ON c.id = o.customer_id
     WHERE o.id = ?`,
    [id],
  );
  if (!order) return null;
  const items = await select<OrderItem>(
    `SELECT oi.*, v.variant_name, v.sku, p.name AS product_name
     FROM order_items oi
     JOIN product_variants v ON v.id = oi.variant_id
     JOIN products p ON p.id = v.product_id
     WHERE oi.order_id = ?
     ORDER BY oi.id`,
    [id],
  );
  const payments = await select<Payment>(
    "SELECT * FROM order_payments WHERE order_id = ? ORDER BY payment_date, id",
    [id],
  );
  return { order, items, payments };
}
