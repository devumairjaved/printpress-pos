import { select, selectOne, runBatch } from "../db/client";
import type { Movement, Variant } from "../db/types";
import { nowStamp, round2 } from "../lib/format";
import { t } from "../lib/i18n";

export const ADD_REASONS = ["Restock", "Correction"] as const;
export const DEDUCT_REASONS = ["Damaged", "Wasted", "Correction"] as const;

export interface AdjustInput {
  variant_id: number;
  /** Positive adds stock, negative removes it. */
  change: number;
  reason: string;
  notes?: string;
}

export async function adjustStock(input: AdjustInput): Promise<void> {
  const change = round2(input.change);
  if (!change) throw new Error(t("Enter a quantity"));
  const allowed = change > 0 ? (ADD_REASONS as readonly string[]) : (DEDUCT_REASONS as readonly string[]);
  if (!allowed.includes(input.reason)) throw new Error(t('"{reason}" is not valid for this adjustment', { reason: input.reason }));

  const current = await selectOne<{ stock_qty: number }>(
    "SELECT stock_qty FROM product_variants WHERE id = ?",
    [input.variant_id],
  );
  if (!current) throw new Error(t("Variant not found"));
  if (current.stock_qty + change < 0) {
    throw new Error(t("Cannot remove {qty}. Only {stock} in stock.", { qty: -change, stock: current.stock_qty }));
  }

  await runBatch([
    {
      sql: "UPDATE product_variants SET stock_qty = ROUND(stock_qty + ?, 3) WHERE id = ?",
      params: [change, input.variant_id],
    },
    {
      sql: "INSERT INTO stock_movements (variant_id, change_qty, reason, notes, created_at) VALUES (?, ?, ?, ?, ?)",
      params: [input.variant_id, change, input.reason, input.notes?.trim() || null, nowStamp()],
    },
  ]);
}

export function listStockLevels(): Promise<Variant[]> {
  return select<Variant>(
    `SELECT v.*, p.name AS product_name, p.category AS product_category
     FROM product_variants v
     JOIN products p ON p.id = v.product_id
     ORDER BY p.name, v.variant_name`,
  );
}

/** Variants at or below their alert level. Variants with no alert level set are skipped. */
export function listLowStock(): Promise<Variant[]> {
  return select<Variant>(
    `SELECT v.*, p.name AS product_name, p.category AS product_category
     FROM product_variants v
     JOIN products p ON p.id = v.product_id
     WHERE v.low_stock_alert > 0 AND v.stock_qty <= v.low_stock_alert
     ORDER BY (v.stock_qty - v.low_stock_alert), p.name`,
  );
}

export function listMovements(variantId?: number, limit = 300): Promise<Movement[]> {
  const where = variantId ? "WHERE m.variant_id = ?" : "";
  const params = variantId ? [variantId, limit] : [limit];
  return select<Movement>(
    `SELECT m.*, v.variant_name, p.name AS product_name
     FROM stock_movements m
     JOIN product_variants v ON v.id = m.variant_id
     JOIN products p ON p.id = v.product_id
     ${where}
     ORDER BY m.created_at DESC, m.id DESC
     LIMIT ?`,
    params,
  );
}
