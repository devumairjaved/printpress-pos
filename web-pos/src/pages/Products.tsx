import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Badge, Button, Card, DataTable, EmptyState, Field, Input, Modal, PageHeader, Textarea } from "../components/ui";
import type { Product, Variant } from "../db/types";
import { deleteProduct, deleteVariant, listProducts, listVariants, saveProduct, saveVariant, type ProductInput, type VariantInput } from "../services/products";
import { money, qty } from "../lib/format";
import { getSettings } from "../lib/settings";
import { errorText, useToast } from "../lib/toast";
import { useT } from "../lib/i18n";

const EMPTY_PRODUCT: ProductInput = { name: "", category: "", unit: "", description: "", is_active: true };
const EMPTY_VARIANT = { variant_name: "", sku: "", cost_price: "", sale_price: "", low_stock_alert: "", opening_stock: "" };

export default function Products() {
  const t = useT();
  const toast = useToast();
  const cur = getSettings().currency;
  const [products, setProducts] = useState<Product[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [search, setSearch] = useState("");

  const [productModal, setProductModal] = useState<{ open: boolean; product: Product | null }>({ open: false, product: null });
  const [variantModal, setVariantModal] = useState<{ open: boolean; variant: Variant | null }>({ open: false, variant: null });

  const load = useCallback(async () => {
    try {
      const [p, v] = await Promise.all([listProducts(), listVariants()]);
      setProducts(p);
      setVariants(v);
      setSelectedId((cur) => cur ?? p[0]?.id ?? null);
    } catch (e) {
      toast.error(errorText(e));
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? products.filter((p) => p.name.toLowerCase().includes(q) || (p.category ?? "").toLowerCase().includes(q)) : products;
  }, [products, search]);

  const selected = products.find((p) => p.id === selectedId) ?? null;
  const selectedVariants = variants.filter((v) => v.product_id === selectedId);

  const removeProduct = async (p: Product) => {
    if (!window.confirm(t('Delete "{name}" and all its variants?', { name: p.name }))) return;
    try {
      await deleteProduct(p.id);
      toast.success(t("Product deleted"));
      setSelectedId(null);
      await load();
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  const removeVariant = async (v: Variant) => {
    if (!window.confirm(t('Delete variant "{name}"?', { name: v.variant_name }))) return;
    try {
      await deleteVariant(v.id);
      toast.success(t("Variant deleted"));
      await load();
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  return (
    <>
      <PageHeader
        title={t("Products & variants")}
        description={t("Your products, and the variants you sell (paper, size, GSM, finishing). Stock is changed on the Stock page.")}
        actions={
          <Button variant="primary" onClick={() => setProductModal({ open: true, product: null })}>
            <Plus size={15} /> {t("New product")}
          </Button>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[300px_1fr]">
        <Card title={t("Products ({count})", { count: products.length })} padded={false}>
          <div className="border-b border-zinc-100 p-3">
            <Input placeholder={t("Search products")} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <ul className="max-h-[70vh] overflow-y-auto p-2">
            {filteredProducts.length === 0 && (
              <li className="p-2">
                <EmptyState>{t("No products yet.")}</EmptyState>
              </li>
            )}
            {filteredProducts.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-start text-sm transition ${
                    selectedId === p.id ? "bg-primary-soft text-primary" : "text-zinc-600 hover:bg-zinc-50"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-zinc-900">{p.name}</span>
                    <span className="block truncate text-xs text-zinc-500">{p.category || t("No category")}</span>
                  </span>
                  {!p.is_active && <Badge>{t("Inactive")}</Badge>}
                </button>
              </li>
            ))}
          </ul>
        </Card>

        {selected ? (
          <div className="space-y-4">
            <Card
              title={selected.name}
              action={
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => setProductModal({ open: true, product: selected })}>
                    <Pencil size={13} /> {t("Edit")}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => removeProduct(selected)}>
                    <Trash2 size={13} /> {t("Delete")}
                  </Button>
                </div>
              }
            >
              <div className="grid grid-cols-3 gap-4 text-sm">
                <Info label={t("Category")} value={selected.category} />
                <Info label={t("Unit")} value={selected.unit} />
                <Info label={t("Status")} value={selected.is_active ? t("Active") : t("Inactive")} />
                {selected.description && <div className="col-span-3 text-zinc-600">{selected.description}</div>}
              </div>
            </Card>

            <Card
              title={t("Variants ({count})", { count: selectedVariants.length })}
              padded={false}
              action={
                <Button size="sm" variant="primary" onClick={() => setVariantModal({ open: true, variant: null })}>
                  <Plus size={13} /> {t("Add variant")}
                </Button>
              }
            >
              <DataTable<Variant>
                rows={selectedVariants}
                rowKey={(v) => v.id}
                empty={t("No variants yet. Add one, e.g. 'Art card 300gsm A4'.")}
                columns={[
                  { header: t("Variant"), cell: (v) => <span className="font-medium text-zinc-900">{v.variant_name}</span> },
                  { header: t("SKU"), cell: (v) => v.sku || <span className="text-zinc-300">-</span> },
                  { header: t("Cost"), align: "right", cell: (v) => money(v.cost_price, cur) },
                  { header: t("Sale price"), align: "right", cell: (v) => money(v.sale_price, cur) },
                  { header: t("Stock"), align: "right", cell: (v) => qty(v.stock_qty) },
                  {
                    header: "",
                    align: "right",
                    cell: (v) => (
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          className="rounded p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900"
                          aria-label={t("Edit variant")}
                          onClick={() => setVariantModal({ open: true, variant: v })}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className="rounded p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                          aria-label={t("Delete variant")}
                          onClick={() => removeVariant(v)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ),
                  },
                ]}
              />
            </Card>
          </div>
        ) : (
          <Card>
            <EmptyState>{t("Create a product to start adding variants.")}</EmptyState>
          </Card>
        )}
      </div>

      <ProductModal
        open={productModal.open}
        product={productModal.product}
        onClose={() => setProductModal({ open: false, product: null })}
        onSaved={async (id) => {
          setProductModal({ open: false, product: null });
          setSelectedId(id);
          await load();
        }}
      />

      {selected && (
        <VariantModal
          open={variantModal.open}
          productId={selected.id}
          variant={variantModal.variant}
          onClose={() => setVariantModal({ open: false, variant: null })}
          onSaved={async () => {
            setVariantModal({ open: false, variant: null });
            await load();
          }}
        />
      )}
    </>
  );
}

function Info({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="mt-0.5 text-zinc-900">{value || "-"}</div>
    </div>
  );
}

function ProductModal({
  open,
  product,
  onClose,
  onSaved,
}: {
  open: boolean;
  product: Product | null;
  onClose: () => void;
  onSaved: (id: number) => void | Promise<void>;
}) {
  const t = useT();
  const toast = useToast();
  const [form, setForm] = useState<ProductInput>(EMPTY_PRODUCT);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(
      product
        ? {
            name: product.name,
            category: product.category ?? "",
            unit: product.unit ?? "",
            description: product.description ?? "",
            is_active: product.is_active === 1,
          }
        : EMPTY_PRODUCT,
    );
  }, [open, product]);

  const save = async () => {
    setBusy(true);
    try {
      const id = await saveProduct(form, product?.id);
      toast.success(product ? t("Product updated") : t("Product created"));
      await onSaved(id);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title={product ? t("Edit product") : t("New product")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" onClick={save} disabled={busy || !form.name.trim()}>
            {t("Save product")}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label={t("Name *")} className="col-span-2">
          <Input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t("e.g. Business cards")} />
        </Field>
        <Field label={t("Category")}>
          <Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder={t("e.g. Printing")} />
        </Field>
        <Field label={t("Unit")}>
          <Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder={t("pcs, sheet, ft...")} />
        </Field>
        <Field label={t("Description")} className="col-span-2">
          <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <label className="col-span-2 flex items-center gap-2 text-sm text-zinc-700">
          <input type="checkbox" className="h-4 w-4 accent-primary" checked={form.is_active !== false} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
          {t("Active (shown on the New Order screen)")}
        </label>
      </div>
    </Modal>
  );
}

function VariantModal({
  open,
  productId,
  variant,
  onClose,
  onSaved,
}: {
  open: boolean;
  productId: number;
  variant: Variant | null;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const t = useT();
  const toast = useToast();
  const [form, setForm] = useState(EMPTY_VARIANT);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(
      variant
        ? {
            variant_name: variant.variant_name,
            sku: variant.sku ?? "",
            cost_price: String(variant.cost_price),
            sale_price: String(variant.sale_price),
            low_stock_alert: String(variant.low_stock_alert),
            opening_stock: "",
          }
        : EMPTY_VARIANT,
    );
  }, [open, variant]);

  const save = async () => {
    const input: VariantInput = {
      variant_name: form.variant_name,
      sku: form.sku,
      cost_price: Number(form.cost_price) || 0,
      sale_price: Number(form.sale_price) || 0,
      low_stock_alert: Number(form.low_stock_alert) || 0,
      opening_stock: Number(form.opening_stock) || 0,
    };
    setBusy(true);
    try {
      await saveVariant(productId, input, variant?.id);
      toast.success(variant ? t("Variant updated") : t("Variant added"));
      await onSaved();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title={variant ? t("Edit variant") : t("New variant")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" onClick={save} disabled={busy || !form.variant_name.trim()}>
            {t("Save variant")}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label={t("Variant name *")} className="col-span-2" hint={t("Describe the spec, e.g. 'Art card 300gsm A4 glossy'")}>
          <Input autoFocus value={form.variant_name} onChange={(e) => setForm({ ...form, variant_name: e.target.value })} />
        </Field>
        <Field label={t("SKU")} hint={t("Optional, must be unique")}>
          <Input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
        </Field>
        <Field label={t("Low-stock alert at")}>
          <Input type="number" min={0} step="any" value={form.low_stock_alert} onChange={(e) => setForm({ ...form, low_stock_alert: e.target.value })} />
        </Field>
        <Field label={t("Cost price")}>
          <Input type="number" min={0} step="any" value={form.cost_price} onChange={(e) => setForm({ ...form, cost_price: e.target.value })} />
        </Field>
        <Field label={t("Sale price")}>
          <Input type="number" min={0} step="any" value={form.sale_price} onChange={(e) => setForm({ ...form, sale_price: e.target.value })} />
        </Field>
        {!variant && (
          <Field label={t("Opening stock")} className="col-span-2" hint={t("Stock you have on hand now. Later changes go through the Stock page.")}>
            <Input type="number" min={0} step="any" value={form.opening_stock} onChange={(e) => setForm({ ...form, opening_stock: e.target.value })} />
          </Field>
        )}
        {variant && <p className="col-span-2 text-xs text-zinc-500">{t("Stock on hand: {qty}. Change it on the Stock page.", { qty: qty(variant.stock_qty) })}</p>}
      </div>
    </Modal>
  );
}
