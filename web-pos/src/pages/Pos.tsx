import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input, PageHeader, Select, Tabs, Textarea } from "../components/ui";
import { CustomerPicker } from "../components/CustomerPicker";
import type { Customer, Payment, Variant } from "../db/types";
import { listVariants } from "../services/products";
import { createOrder, getOrder, PAYMENT_METHODS, updateOrder, updatePayment } from "../services/orders";
import { selectOne } from "../db/client";
import type { CustomerInput } from "../services/customers";
import { money, num, qty, round2, sum, today } from "../lib/format";
import { getSettings } from "../lib/settings";
import { errorText, useToast } from "../lib/toast";
import { useT } from "../lib/i18n";

interface Line {
  variant_id: number;
  qty: string;
  unit_price: string;
}

type PayMode = "full" | "partial" | "unpaid";

const EMPTY_NEW: CustomerInput = { name: "", phone: "", company_name: "", address: "", notes: "" };

export default function Pos({ editId }: { editId?: number } = {}) {
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const cur = getSettings().currency;

  const [variants, setVariants] = useState<Variant[]>([]);
  const [search, setSearch] = useState("");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [newCust, setNewCust] = useState<CustomerInput | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [discount, setDiscount] = useState("0");
  const [payMode, setPayMode] = useState<PayMode>("full");
  const [partialAmount, setPartialAmount] = useState("");
  const [method, setMethod] = useState<string>("Cash");
  const [orderDate, setOrderDate] = useState(today());
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  // Edit mode: opened from an existing invoice.
  const editMode = editId !== undefined && !Number.isNaN(editId);
  const [editNo, setEditNo] = useState("");
  const [paidSoFar, setPaidSoFar] = useState(0);
  const [oldQtyMap, setOldQtyMap] = useState<Map<number, number>>(new Map());
  const [editPayments, setEditPayments] = useState<Payment[]>([]);

  useEffect(() => {
    listVariants({ activeOnly: true })
      .then(setVariants)
      .catch((e) => toast.error(errorText(e)));
  }, [toast]);

  useEffect(() => {
    if (!editMode) return;
    getOrder(editId!)
      .then(async (d) => {
        if (!d) {
          toast.error(t("This invoice was not found."));
          return;
        }
        const o = d.order;
        setEditNo(o.invoice_no ?? "");
        if (o.customer_id) setCustomer(await selectOne<Customer>("SELECT * FROM customers WHERE id = ?", [o.customer_id]));
        setLines(d.items.map((i) => ({ variant_id: i.variant_id, qty: String(i.qty), unit_price: String(i.unit_price) })));
        setDiscount(String(o.discount));
        setOrderDate(o.order_date);
        setNotes(o.notes ?? "");
        setPaidSoFar(round2(sum(d.payments.map((p) => p.amount))));
        setEditPayments(d.payments);
        const m = new Map<number, number>();
        d.items.forEach((i) => m.set(i.variant_id, (m.get(i.variant_id) ?? 0) + i.qty));
        setOldQtyMap(m);
      })
      .catch((e) => toast.error(errorText(e)));
    // Loads once for the invoice being edited.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  /** Reloads only the payments and the paid amount (after a payment is edited). */
  const refreshPayments = () =>
    getOrder(editId!).then((d) => {
      if (!d) return;
      setEditPayments(d.payments);
      setPaidSoFar(round2(sum(d.payments.map((p) => p.amount))));
    });

  const byId = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  /** Stock available for a product: current stock plus what this invoice already has. */
  const availableFor = (vid: number) => (byId.get(vid)?.stock_qty ?? 0) + (oldQtyMap.get(vid) ?? 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return variants;
    return variants.filter(
      (v) =>
        (v.product_name ?? "").toLowerCase().includes(q) ||
        v.variant_name.toLowerCase().includes(q) ||
        (v.sku ?? "").toLowerCase().includes(q),
    );
  }, [variants, search]);

  const total = round2(lines.reduce((s, l) => s + num(l.qty) * num(l.unit_price), 0));
  const discountVal = round2(Math.max(0, num(discount)));
  const net = round2(total - discountVal);
  const paidNow = editMode
    ? Math.min(paidSoFar, net)
    : payMode === "full" ? net : payMode === "unpaid" ? 0 : round2(Math.min(Math.max(0, num(partialAmount)), net));
  const due = Math.max(0, round2(net - paidNow));

  const addVariant = (v: Variant) => {
    setLines((ls) => {
      const existing = ls.find((l) => l.variant_id === v.id);
      if (existing) {
        return ls.map((l) => (l.variant_id === v.id ? { ...l, qty: String(num(l.qty) + 1) } : l));
      }
      return [...ls, { variant_id: v.id, qty: "1", unit_price: String(v.sale_price) }];
    });
  };

  const updateLine = (vid: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.variant_id === vid ? { ...l, ...patch } : l)));

  const removeLine = (vid: number) => setLines((ls) => ls.filter((l) => l.variant_id !== vid));

  const hasCustomer = !!customer || !!newCust?.name.trim();

  const submit = async () => {
    if (!lines.length) return toast.error(t("Add at least one product"));
    for (const l of lines) {
      const v = byId.get(l.variant_id);
      if (!(num(l.qty) > 0)) return toast.error(t("Quantity must be greater than zero"));
      if (v && num(l.qty) > availableFor(l.variant_id)) {
        return toast.error(t("Only {qty} in stock for {product} - {variant}", { qty: qty(v.stock_qty), product: v.product_name ?? "", variant: v.variant_name }));
      }
    }
    if (discountVal > total) return toast.error(t("Discount cannot be more than the total"));
    if (payMode === "partial" && !(num(partialAmount) > 0)) return toast.error(t("Enter the advance amount received"));
    if (payMode === "partial" && num(partialAmount) >= net) return toast.error(t("Advance is equal to the full amount. Choose Full payment."));
    if (payMode !== "full" && !hasCustomer) return toast.error(t("Udhaar and advance sales need a customer"));

    setSaving(true);
    try {
      if (editMode) {
        await updateOrder(editId!, {
          customerId: customer?.id ?? null,
          newCustomer: !customer && newCust?.name.trim() ? newCust : undefined,
          lines: lines.map((l) => ({ variant_id: l.variant_id, qty: num(l.qty), unit_price: num(l.unit_price) })),
          discount: discountVal,
          paidNow: 0,
          paymentMethod: method,
          orderDate,
          notes,
        });
        toast.success(t("Invoice updated"));
        navigate(`/orders/${editId}`);
        return;
      }
      const id = await createOrder({
        customerId: customer?.id ?? null,
        newCustomer: !customer && newCust?.name.trim() ? newCust : undefined,
        lines: lines.map((l) => ({ variant_id: l.variant_id, qty: num(l.qty), unit_price: num(l.unit_price) })),
        discount: discountVal,
        paidNow,
        paymentMethod: method,
        orderDate,
        notes,
      });
      toast.success(t("Invoice saved and stock updated"));
      navigate(`/orders/${id}`);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const clearOrder = () => {
    setLines([]);
    setDiscount("0");
    setPartialAmount("");
    setNotes("");
  };

  const methodLabel: Record<string, string> = {
    Cash: t("Cash"),
    "Bank Transfer": t("Bank Transfer"),
    Card: t("Card"),
    Cheque: t("Cheque"),
    Other: t("Other"),
  };

  return (
    <>
      <PageHeader title={editMode ? t("Edit order {no}", { no: editNo }) : t("New order")} description={t("Pick products, choose the customer, then take payment.")} />

      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <Card title={t("Customer")}>
            {!customer && !newCust && (
              <CustomerPicker
                selected={customer}
                onSelect={(c) => {
                  setCustomer(c);
                  setNewCust(null);
                }}
                onNewCustomer={(name, phone) => {
                  setCustomer(null);
                  setNewCust({ ...EMPTY_NEW, name, phone });
                }}
              />
            )}
            {customer && <CustomerPicker selected={customer} onSelect={() => setCustomer(null)} onNewCustomer={() => {}} />}
            {!customer && newCust && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-500">{t("New customer. Saved with this invoice.")}</span>
                  <Button size="sm" variant="ghost" onClick={() => setNewCust(null)}>
                    {t("Clear")}
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t("Name *")}>
                    <Input value={newCust.name} onChange={(e) => setNewCust({ ...newCust, name: e.target.value })} />
                  </Field>
                  <Field label={t("Phone")}>
                    <Input value={newCust.phone} onChange={(e) => setNewCust({ ...newCust, phone: e.target.value })} />
                  </Field>
                  <Field label={t("Company")}>
                    <Input value={newCust.company_name} onChange={(e) => setNewCust({ ...newCust, company_name: e.target.value })} />
                  </Field>
                  <Field label={t("Address")}>
                    <Input value={newCust.address} onChange={(e) => setNewCust({ ...newCust, address: e.target.value })} />
                  </Field>
                </div>
              </div>
            )}
            {!customer && !newCust && (
              <p className="mt-2 text-xs text-zinc-400">{t("No customer selected: this is a walk-in sale (full payment only).")}</p>
            )}
          </Card>

          <Card title={t("Products")} action={<span className="text-xs text-zinc-400">{t("{count} variants", { count: variants.length })}</span>}>
            <Input placeholder={t("Search product, variant or SKU")} value={search} onChange={(e) => setSearch(e.target.value)} />
            <div className="mt-3 grid max-h-[340px] grid-cols-2 gap-2 overflow-y-auto pe-1 md:grid-cols-3">
              {filtered.length === 0 && (
                <div className="col-span-full">
                  <EmptyState>{t("No products. Add them under Products first.")}</EmptyState>
                </div>
              )}
              {filtered.map((v) => {
                const out = v.stock_qty <= 0;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={out}
                    onClick={() => addVariant(v)}
                    className="flex flex-col items-start rounded-md border border-zinc-200 p-3 text-start transition hover:border-zinc-400 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    <span className="text-xs text-zinc-500">{v.product_name}</span>
                    <span className="text-sm font-medium text-zinc-900">{v.variant_name}</span>
                    <span className="mt-2 flex w-full items-center justify-between text-xs">
                      <span className="font-semibold text-zinc-900">{money(v.sale_price, cur)}</span>
                      {out ? <Badge tone="red">{t("Out")}</Badge> : <span className="text-zinc-500">{t("{qty} in stock", { qty: qty(v.stock_qty) })}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card title={t("Items ({count})", { count: lines.length })} padded={false}>
            {lines.length === 0 ? (
              <div className="p-4">
                <EmptyState>{t("Click a product above to add it.")}</EmptyState>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-200 bg-zinc-50/60 text-xs text-zinc-500">
                      <th className="px-4 py-2 text-start font-medium">{t("Item")}</th>
                      <th className="px-2 py-2 text-end font-medium">{t("Qty")}</th>
                      <th className="px-2 py-2 text-end font-medium">{t("Rate")}</th>
                      <th className="px-4 py-2 text-end font-medium">{t("Amount")}</th>
                      <th className="w-10" />
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => {
                      const v = byId.get(l.variant_id);
                      const over = v && num(l.qty) > availableFor(l.variant_id);
                      return (
                        <tr key={l.variant_id} className="border-b border-zinc-100">
                          <td className="px-4 py-2">
                            <div className="font-medium text-zinc-900">{v?.product_name ?? t("Removed product")}</div>
                            <div className="text-xs text-zinc-500">
                              {v?.variant_name} · {t("stock {qty}", { qty: v ? qty(v.stock_qty) : 0 })}
                              {over && <span className="ms-1 text-red-600">({t("not enough")})</span>}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-end">
                            <Input
                              type="number"
                              min={0}
                              step="any"
                              value={l.qty}
                              onChange={(e) => updateLine(l.variant_id, { qty: e.target.value })}
                              className="ms-auto w-24 text-end"
                            />
                          </td>
                          <td className="px-2 py-2 text-end">
                            <Input
                              type="number"
                              min={0}
                              step="any"
                              value={l.unit_price}
                              onChange={(e) => updateLine(l.variant_id, { unit_price: e.target.value })}
                              className="ms-auto w-28 text-end"
                            />
                          </td>
                          <td className="px-4 py-2 text-end font-medium tabular-nums">{money(num(l.qty) * num(l.unit_price), "").trim()}</td>
                          <td className="px-2 py-2 text-end">
                            <button
                              type="button"
                              onClick={() => removeLine(l.variant_id)}
                              className="rounded p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                              aria-label={t("Remove item")}
                            >
                              <Trash2 size={15} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card title={t("Payment")}>
            <div className="space-y-3 text-sm">
              <Row label={t("Subtotal")} value={money(total, cur)} />
              <div className="flex items-center justify-between gap-3">
                <span className="text-zinc-600">{t("Discount")}</span>
                <Input type="number" min={0} step="any" value={discount} onChange={(e) => setDiscount(e.target.value)} className="w-32 text-end" />
              </div>
              <div className="flex items-center justify-between border-t border-zinc-100 pt-3 text-base font-semibold">
                <span>{t("Net amount")}</span>
                <span className="tabular-nums">{money(net, cur)}</span>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {!editMode && <Tabs<PayMode>
                value={payMode}
                onChange={(m) => setPayMode(m)}
                items={[
                  { value: "full", label: t("Full") },
                  { value: "partial", label: t("Advance") },
                  { value: "unpaid", label: t("Udhaar") },
                ]}
              />}
              {!editMode && payMode === "partial" && (
                <Field label={t("Advance received")} hint={t("Balance after advance: {amount}", { amount: money(Math.max(0, net - num(partialAmount)), cur) })}>
                  <Input type="number" min={0} step="any" value={partialAmount} onChange={(e) => setPartialAmount(e.target.value)} placeholder="0.00" />
                </Field>
              )}
              {!editMode && payMode === "unpaid" && <p className="text-xs text-zinc-500">{t("Nothing received now. The full amount is added to the customer's balance.")}</p>}
              {!editMode && payMode !== "unpaid" && (
                <Field label={t("Payment method")}>
                  <Select value={method} onChange={(e) => setMethod(e.target.value)}>
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {methodLabel[m]}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              <div className="grid grid-cols-2 gap-2 rounded-md bg-zinc-50 p-3 text-sm">
                <span className="text-zinc-600">{t("Paid now")}</span>
                <span className="text-end tabular-nums font-medium">{money(paidNow, cur)}</span>
                <span className="text-zinc-600">{t("Due (udhaar)")}</span>
                <span className={`text-end tabular-nums font-semibold ${due > 0 ? "text-amber-600" : "text-emerald-600"}`}>{money(due, cur)}</span>
              </div>
            </div>
          </Card>

          {editMode && editPayments.length > 0 && (
            <Card title={t("Payments")}>
              <div className="space-y-3">
                {editPayments.map((p) => (
                  <EditablePaymentRow key={`${p.id}-${p.payment_date}-${p.amount}-${p.payment_method}`} payment={p} onSaved={() => void refreshPayments()} />
                ))}
              </div>
            </Card>
          )}

          <Card title={t("Order details")}>
            <div className="space-y-3">
              <Field label={t("Order date")}>
                <Input type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
              </Field>
              <Field label={t("Notes")}>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("Job details, finishing, delivery date...")} />
              </Field>
            </div>
            <Button variant="primary" className="mt-4 h-10 w-full" onClick={submit} disabled={saving || !lines.length}>
              {saving ? t("Saving...") : editMode ? t("Update invoice · {amount}", { amount: money(net, cur) }) : t("Save invoice · {amount}", { amount: money(net, cur) })}
            </Button>
            <Button variant="ghost" className="mt-2 w-full" onClick={clearOrder}>
              {t("Clear order")}
            </Button>
          </Card>
        </div>
      </div>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-zinc-600">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

/** One existing payment, editable inside the invoice edit screen. */
function EditablePaymentRow({ payment, onSaved }: { payment: Payment; onSaved: () => void }) {
  const t = useT();
  const toast = useToast();
  const [amount, setAmount] = useState(String(payment.amount));
  const [method, setMethod] = useState<string>(payment.payment_method);
  const [date, setDate] = useState(payment.payment_date);
  const [notes, setNotes] = useState(payment.notes ?? "");
  const [busy, setBusy] = useState(false);

  const methodLabel: Record<string, string> = {
    Cash: t("Cash"),
    "Bank Transfer": t("Bank Transfer"),
    Card: t("Card"),
    Cheque: t("Cheque"),
    Other: t("Other"),
  };

  const save = async () => {
    setBusy(true);
    try {
      await updatePayment(payment.id, { amount: num(amount), method, date, notes });
      toast.success(t("Payment updated"));
      onSaved();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-3 rounded-md border border-zinc-200 p-3 sm:grid-cols-2">
      <Field label={t("Date")}>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <Field label={t("Payment method")}>
        <Select value={method} onChange={(e) => setMethod(e.target.value)}>
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {methodLabel[m]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("Amount received")}>
        <Input type="number" min={0} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <Field label={t("Notes")}>
        <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button size="sm" variant="primary" disabled={busy} onClick={() => void save()}>
          {busy ? t("Saving...") : t("Save payment")}
        </Button>
      </div>
    </div>
  );
}
