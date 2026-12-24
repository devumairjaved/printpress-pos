import { select, selectOne, runBatch } from "../db/client";
import type { Category, Transaction, TxType } from "../db/types";
import { round2 } from "../lib/format";
import { t } from "../lib/i18n";

/** Used automatically for order payments. It can be neither renamed nor deleted. */
export const SALES_CATEGORY_NAME = "Sales Receipts";

export function listCategories(type?: TxType): Promise<Category[]> {
  if (type) {
    return select<Category>("SELECT * FROM finance_categories WHERE type = ? ORDER BY name", [type]);
  }
  return select<Category>("SELECT * FROM finance_categories ORDER BY type, name");
}

export interface CategoryInput {
  name: string;
  type: TxType;
}

export async function saveCategory(input: CategoryInput, id?: number): Promise<void> {
  const name = input.name.trim();
  if (!name) throw new Error(t("Category name is required"));

  if (id) {
    const existing = await selectOne<Category>("SELECT * FROM finance_categories WHERE id = ?", [id]);
    if (existing?.name === SALES_CATEGORY_NAME && (existing.name !== name || existing.type !== input.type)) {
      throw new Error(t('"{name}" is used by the system and cannot be changed', { name: SALES_CATEGORY_NAME }));
    }
  }

  const dup = await selectOne<{ id: number }>(
    "SELECT id FROM finance_categories WHERE LOWER(name) = LOWER(?) AND type = ? AND id IS NOT ?",
    [name, input.type, id ?? null],
  );
  if (dup) throw new Error(t("A category with this name already exists for this type"));

  if (id) {
    await runBatch([{ sql: "UPDATE finance_categories SET name = ?, type = ? WHERE id = ?", params: [name, input.type, id] }]);
  } else {
    await runBatch([{ sql: "INSERT INTO finance_categories (name, type) VALUES (?, ?)", params: [name, input.type] }]);
  }
}

export async function deleteCategory(id: number): Promise<void> {
  const cat = await selectOne<Category>("SELECT * FROM finance_categories WHERE id = ?", [id]);
  if (!cat) return;
  if (cat.name === SALES_CATEGORY_NAME) {
    throw new Error(t('"{name}" is used by the system and cannot be deleted', { name: SALES_CATEGORY_NAME }));
  }
  const used = await selectOne<{ n: number }>("SELECT COUNT(*) AS n FROM transactions WHERE category_id = ?", [id]);
  if ((used?.n ?? 0) > 0) {
    throw new Error(t("This category has transactions. Move or delete them first."));
  }
  await runBatch([{ sql: "DELETE FROM finance_categories WHERE id = ?", params: [id] }]);
}

export interface TransactionFilter {
  from: string;
  to: string;
  type?: TxType | "";
}

export function listTransactions(f: TransactionFilter): Promise<Transaction[]> {
  const params: unknown[] = [f.from, f.to];
  let extra = "";
  if (f.type) {
    extra = " AND t.type = ?";
    params.push(f.type);
  }
  return select<Transaction>(
    `SELECT t.*, c.name AS category_name, o.invoice_no
     FROM transactions t
     JOIN finance_categories c ON c.id = t.category_id
     LEFT JOIN orders o ON o.id = t.reference_order_id
     WHERE t.transaction_date BETWEEN ? AND ?${extra}
     ORDER BY t.transaction_date DESC, t.id DESC`,
    params,
  );
}

export interface ManualTransactionInput {
  type: TxType;
  category_id: number;
  amount: number;
  date: string;
  description?: string;
}

export async function addTransaction(input: ManualTransactionInput): Promise<void> {
  const amount = round2(input.amount);
  if (!(amount > 0)) throw new Error(t("Amount must be greater than zero"));
  const cat = await selectOne<Category>("SELECT * FROM finance_categories WHERE id = ?", [input.category_id]);
  if (!cat) throw new Error(t("Choose a category"));
  if (cat.type !== input.type) throw new Error(t('"{name}" is an {type} category', { name: cat.name, type: cat.type }));

  await runBatch([
    {
      sql: `INSERT INTO transactions (category_id, type, amount, transaction_date, reference_order_id, description)
            VALUES (?, ?, ?, ?, NULL, ?)`,
      params: [input.category_id, input.type, amount, input.date, input.description?.trim() || null],
    },
  ]);
}

export async function deleteTransaction(id: number): Promise<void> {
  const row = await selectOne<Transaction>("SELECT * FROM transactions WHERE id = ?", [id]);
  if (!row) return;
  if (row.reference_order_id) {
    throw new Error(t("Payments from invoices are removed through the invoice, not here"));
  }
  await runBatch([{ sql: "DELETE FROM transactions WHERE id = ?", params: [id] }]);
}
