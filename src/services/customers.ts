import { select, selectOne, runBatch } from "../db/client";
import type { Customer, CustomerRow, Order, Payment } from "../db/types";
import { round2 } from "../lib/format";
import { t } from "../lib/i18n";

export interface CustomerInput {
  name: string;
  phone?: string;
  company_name?: string;
  address?: string;
  notes?: string;
}

const clean = (s?: string) => (s && s.trim() ? s.trim() : null);

/** Auto-suggest used on the New Order screen: matches name, phone or company. */
export function searchCustomers(query: string, limit = 8): Promise<Customer[]> {
  const q = query.trim();
  if (!q) return Promise.resolve([]);
  const term = `%${q}%`;
  return select<Customer>(
    `SELECT * FROM customers
     WHERE name LIKE ? OR phone LIKE ? OR company_name LIKE ?
     ORDER BY name LIMIT ?`,
    [term, term, term, limit],
  );
}

export function listCustomers(query = ""): Promise<CustomerRow[]> {
  const q = query.trim();
  const term = `%${q}%`;
  return select<CustomerRow>(
    `SELECT c.*,
            COALESCE(SUM(o.net_amount), 0) AS billed,
            COALESCE(SUM(o.due_amount), 0) AS pending
     FROM customers c
     LEFT JOIN orders o ON o.customer_id = c.id
     WHERE (? = '' OR c.name LIKE ? OR c.phone LIKE ? OR c.company_name LIKE ?)
     GROUP BY c.id
     ORDER BY c.name`,
    [q, term, term, term],
  );
}

export async function getCustomer(id: number): Promise<Customer | null> {
  return selectOne<Customer>("SELECT * FROM customers WHERE id = ?", [id]);
}

export async function saveCustomer(input: CustomerInput, id?: number): Promise<number> {
  const name = input.name.trim();
  if (!name) throw new Error(t("Customer name is required"));
  const params = [name, clean(input.phone), clean(input.company_name), clean(input.address), clean(input.notes)];

  if (id) {
    await runBatch([
      {
        sql: "UPDATE customers SET name = ?, phone = ?, company_name = ?, address = ?, notes = ? WHERE id = ?",
        params: [...params, id],
      },
    ]);
    return id;
  }
  const [newId] = await runBatch([
    {
      sql: "INSERT INTO customers (name, phone, company_name, address, notes) VALUES (?, ?, ?, ?, ?)",
      params,
    },
  ]);
  return newId;
}

export async function deleteCustomer(id: number): Promise<void> {
  const row = await selectOne<{ n: number }>("SELECT COUNT(*) AS n FROM orders WHERE customer_id = ?", [id]);
  if (row && row.n > 0) {
    throw new Error(t("This customer has invoices and cannot be deleted. Keep the record for the ledger."));
  }
  await runBatch([{ sql: "DELETE FROM customers WHERE id = ?", params: [id] }]);
}

export interface Ledger {
  customer: Customer;
  billed: number;
  paid: number;
  pending: number;
  orders: Order[];
  payments: Payment[];
}

export async function customerLedger(id: number): Promise<Ledger | null> {
  const customer = await getCustomer(id);
  if (!customer) return null;

  const totals = await selectOne<{ billed: number; paid: number; pending: number }>(
    `SELECT COALESCE(SUM(net_amount),0) AS billed,
            COALESCE(SUM(paid_amount),0) AS paid,
            COALESCE(SUM(due_amount),0) AS pending
     FROM orders WHERE customer_id = ?`,
    [id],
  );

  const orders = await select<Order>(
    "SELECT * FROM orders WHERE customer_id = ? ORDER BY order_date DESC, id DESC",
    [id],
  );

  const payments = await select<Payment>(
    `SELECT p.*, o.invoice_no FROM order_payments p
     JOIN orders o ON o.id = p.order_id
     WHERE o.customer_id = ?
     ORDER BY p.payment_date DESC, p.id DESC`,
    [id],
  );

  return {
    customer,
    billed: round2(totals?.billed ?? 0),
    paid: round2(totals?.paid ?? 0),
    pending: round2(totals?.pending ?? 0),
    orders,
    payments,
  };
}
