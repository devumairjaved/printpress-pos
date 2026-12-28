import { select, selectOne, runBatch } from "../db/client";
import type { Product, Variant } from "../db/types";
import { nowStamp } from "../lib/format";
import { t } from "../lib/i18n";

export interface ProductInput {
  name: string;
  category?: string;
  unit?: string;
  description?: string;
  is_active?: boolean;
}

export interface VariantInput {
  variant_name: string;
  sku?: string;
  cost_price: number;
  sale_price: number;
  low_stock_alert: number;
  /** Only used when creating a variant: the opening stock. */
  opening_stock?: number;
}

const clean = (s?: string) => (s && s.trim() ? s.trim() : null);

export function listProducts(): Promise<Product[]> {
  return select<Product>("SELECT * FROM products ORDER BY name");
}

export function listVariants(opts: { activeOnly?: boolean; productId?: number } = {}): Promise<Variant[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.activeOnly) where.push("p.is_active = 1");
  if (opts.productId) {
    where.push("v.product_id = ?");
    params.push(opts.productId);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  return select<Variant>(
    `SELECT v.*, p.name AS product_name, p.category AS product_category
     FROM product_variants v
     JOIN products p ON p.id = v.product_id
     ${clause}
     ORDER BY p.name, v.variant_name`,
    params,
  );
}

export async function saveProduct(input: ProductInput, id?: number): Promise<number> {
  const name = input.name.trim();
  if (!name) throw new Error(t("Product name is required"));
  const active = input.is_active === false ? 0 : 1;
  if (id) {
    await runBatch([
      {
        sql: "UPDATE products SET name = ?, category = ?, unit = ?, description = ?, is_active = ? WHERE id = ?",
        params: [name, clean(input.category), clean(input.unit), clean(input.description), active, id],
      },
    ]);
    return id;
  }
  const [newId] = await runBatch([
    {
      sql: "INSERT INTO products (name, category, unit, description, is_active) VALUES (?, ?, ?, ?, ?)",
      params: [name, clean(input.category), clean(input.unit), clean(input.description), active],
    },
  ]);
  return newId;
}

async function usedInSales(variantIds: number[]): Promise<boolean> {
  if (!variantIds.length) return false;
  const marks = variantIds.map(() => "?").join(",");
  const row = await selectOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM order_items WHERE variant_id IN (${marks})`,
    variantIds,
  );
  return (row?.n ?? 0) > 0;
}

export async function deleteProduct(id: number): Promise<void> {
  const variants = await listVariants({ productId: id });
  if (await usedInSales(variants.map((v) => v.id))) {
    throw new Error(t("This product has been sold and cannot be deleted. Mark it inactive instead."));
  }
  const statements = [
    ...variants.map((v) => ({ sql: "DELETE FROM stock_movements WHERE variant_id = ?", params: [v.id] })),
    { sql: "DELETE FROM product_variants WHERE product_id = ?", params: [id] },
    { sql: "DELETE FROM products WHERE id = ?", params: [id] },
  ];
  await runBatch(statements);
}

export async function saveVariant(productId: number, input: VariantInput, id?: number): Promise<void> {
  const name = input.variant_name.trim();
  if (!name) throw new Error(t("Variant name is required (e.g. 'Art card 300gsm A4')"));
  if (input.cost_price < 0 || input.sale_price < 0) throw new Error(t("Prices cannot be negative"));
  const sku = clean(input.sku);

  if (id) {
    await runBatch([
      {
        sql: `UPDATE product_variants
              SET variant_name = ?, sku = ?, cost_price = ?, sale_price = ?, low_stock_alert = ?
              WHERE id = ?`,
        params: [name, sku, input.cost_price, input.sale_price, input.low_stock_alert, id],
      },
    ]);
    return;
  }

  const opening = input.opening_stock ?? 0;
  const statements: { sql: string; params?: unknown[] }[] = [
    {
      sql: `INSERT INTO product_variants (product_id, variant_name, sku, cost_price, sale_price, stock_qty, low_stock_alert)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      params: [productId, name, sku, input.cost_price, input.sale_price, opening, input.low_stock_alert],
    },
  ];
  if (opening !== 0) {
    statements.push({
      sql: `INSERT INTO stock_movements (variant_id, change_qty, reason, notes, created_at)
            VALUES ((SELECT MAX(id) FROM product_variants), ?, 'Opening stock', NULL, ?)`,
      params: [opening, nowStamp()],
    });
  }
  await runBatch(statements);
}

export async function deleteVariant(id: number): Promise<void> {
  if (await usedInSales([id])) {
    throw new Error(t("This variant has been sold and cannot be deleted."));
  }
  await runBatch([
    { sql: "DELETE FROM stock_movements WHERE variant_id = ?", params: [id] },
    { sql: "DELETE FROM product_variants WHERE id = ?", params: [id] },
  ]);
}
