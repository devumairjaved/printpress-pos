import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, MessageCircle, Pencil, Printer, Trash2 } from "lucide-react";
import { Badge, Button, Card, DataTable, Field, Input, Modal, PageHeader, Select, Textarea, statusTone } from "../components/ui";
import { InvoiceView } from "../components/InvoiceView";
import { addPayment, deletePayment, getOrder, PAYMENT_METHODS, updatePayment, type OrderDetail as Detail } from "../services/orders";
import { sendInvoiceToWhatsApp } from "../services/invoiceImage";
import { selectOne } from "../db/client";
import type { Customer } from "../db/types";
import type { OrderItem, Payment } from "../db/types";
import { money, prettyDate, qty, round2, today } from "../lib/format";
import { getSettings, saveSettings, type PrintFormat } from "../lib/settings";
import { errorText, useToast } from "../lib/toast";
import { useT } from "../lib/i18n";

export default function OrderDetail() {
  const t = useT();
  const { id } = useParams();
  const orderId = Number(id);
  const toast = useToast();
  const navigate = useNavigate();
  const settings = getSettings();
  const cur = settings.currency;

  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [printOpen, setPrintOpen] = useState(false);
  const [format, setFormat] = useState<PrintFormat>(settings.printFormat);
  const [sending, setSending] = useState(false);
  const [editPayment, setEditPayment] = useState<Payment | null>(null);

  const removePayment = async (p: Payment) => {
    if (!window.confirm(t("Delete this payment of {amount}? The balance will go back up.", { amount: money(p.amount, cur) }))) return;
    try {
      await deletePayment(p.id);
      toast.success(t("Payment deleted"));
      load();
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  const sendWhatsApp = async () => {
    if (!detail) return;
    setSending(true);
    try {
      const customer = detail.order.customer_id
        ? await selectOne<Customer>("SELECT * FROM customers WHERE id = ?", [detail.order.customer_id])
        : null;
      const result = await sendInvoiceToWhatsApp(detail, customer);
      toast.success(
        result === "copied"
          ? t("Invoice image copy ho gayi. WhatsApp mein Ctrl+V dabayein.")
          : t("Invoice image download ho gayi. WhatsApp mein attach karein."),
      );
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setSending(false);
    }
  };

  const load = useCallback(async () => {
    try {
      setDetail(await getOrder(orderId));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [orderId, toast]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <div className="text-sm text-zinc-500">{t("Loading...")}</div>;
  if (!detail) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-zinc-600">{t("This invoice was not found.")}</p>
        <Link to="/orders" className="text-sm font-medium underline">
          {t("Back to orders")}
        </Link>
      </div>
    );
  }

  const { order, items, payments } = detail;

  return (
    <>
      <div className="mb-4 flex items-center gap-2 text-sm">
        <Link to="/orders" className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-900">
          <ArrowLeft size={14} className="rtl:rotate-180" /> {t("Orders")}
        </Link>
      </div>
      <PageHeader
        title={order.invoice_no ?? t("Order {id}", { id: order.id })}
        description={[prettyDate(order.order_date), order.customer_name ?? t("Walk-in customer"), order.customer_phone].filter(Boolean).join(" · ")}
        actions={
          <>
            <Badge tone={statusTone(order.status)}>{t(order.status)}</Badge>
            {order.customer_id && <Button onClick={() => navigate(`/customers/${order.customer_id}`)}>{t("View ledger")}</Button>}
            <Button onClick={() => navigate(`/orders/${order.id}/edit`)}>
              <Pencil size={15} /> {t("Edit invoice")}
            </Button>
            <Button onClick={sendWhatsApp} disabled={sending}>
              <MessageCircle size={15} /> {sending ? t("Saving...") : t("WhatsApp invoice")}
            </Button>
            <Button variant="primary" onClick={() => setPrintOpen(true)}>
              <Printer size={15} /> {t("Print invoice")}
            </Button>
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <Card title={t("Items")} padded={false}>
            <DataTable<OrderItem>
              rows={items}
              rowKey={(i) => i.id}
              columns={[
                {
                  header: t("Product"),
                  cell: (i) => (
                    <div>
                      <div className="font-medium text-zinc-900">{i.product_name}</div>
                      <div className="text-xs text-zinc-500">
                        {i.variant_name}
                        {i.sku ? ` · ${i.sku}` : ""}
                      </div>
                    </div>
                  ),
                },
                { header: t("Qty"), align: "right", cell: (i) => qty(i.qty) },
                { header: t("Rate"), align: "right", cell: (i) => money(i.unit_price, cur) },
                { header: t("Amount"), align: "right", cell: (i) => money(i.subtotal, cur) },
                { header: t("Cost (COGS)"), align: "right", cell: (i) => <span className="text-zinc-400">{money(i.unit_cost * i.qty, cur)}</span> },
              ]}
            />
          </Card>

          <Card title={t("Payments")} padded={false}>
            <DataTable<Payment>
              rows={payments}
              rowKey={(p) => p.id}
              empty={t("No payments yet.")}
              columns={[
                { header: t("Date"), cell: (p) => prettyDate(p.payment_date) },
                { header: t("Method"), cell: (p) => p.payment_method },
                { header: t("Notes"), cell: (p) => <span className="text-zinc-500">{p.notes ?? ""}</span> },
                { header: t("Amount"), align: "right", cell: (p) => money(p.amount, cur) },
                {
                  header: "",
                  align: "right",
                  cell: (p) => (
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setEditPayment(p)}
                        className="rounded p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900"
                        aria-label={t("Edit payment")}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => removePayment(p)}
                        className="rounded p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                        aria-label={t("Delete payment")}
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

        <div className="space-y-4">
          <Card title={t("Totals")}>
            <dl className="space-y-2 text-sm">
              <Line label={t("Total")} value={money(order.total_amount, cur)} />
              <Line label={t("Discount")} value={`- ${money(order.discount, cur)}`} />
              <Line label={t("Net amount")} value={money(order.net_amount, cur)} strong />
              <Line label={t("Paid")} value={money(order.paid_amount, cur)} />
              <Line label={t("Balance due")} value={money(order.due_amount, cur)} strong tone={order.due_amount > 0 ? "warn" : "good"} />
            </dl>
            {order.notes && <p className="mt-4 rounded-md bg-zinc-50 p-3 text-xs text-zinc-600">{order.notes}</p>}
          </Card>

          {order.due_amount > 0 ? (
            <AddPaymentCard
              orderId={order.id}
              due={order.due_amount}
              cur={cur}
              onSaved={() => {
                toast.success(t("Payment recorded"));
                load();
              }}
            />
          ) : (
            <Card>
              <div className="text-sm text-emerald-700">{t("This invoice is fully paid.")}</div>
            </Card>
          )}
        </div>
      </div>

      {editPayment && (
        <PaymentEditModal
          payment={editPayment}
          onClose={() => setEditPayment(null)}
          onSaved={() => {
            setEditPayment(null);
            toast.success(t("Payment updated"));
            load();
          }}
        />
      )}

      <Modal
        open={printOpen}
        title={t("Print preview")}
        width="max-w-3xl"
        onClose={() => setPrintOpen(false)}
        footer={
          <>
            <Select
              className="me-auto w-44"
              value={format}
              onChange={(e) => {
                const f = e.target.value as PrintFormat;
                setFormat(f);
                saveSettings({ printFormat: f });
              }}
            >
              <option value="A4">A4</option>
              <option value="A5">A5</option>
              <option value="Thermal">{t("Thermal 80mm")}</option>
            </Select>
            <Button onClick={() => setPrintOpen(false)}>{t("Close")}</Button>
            <Button variant="primary" onClick={() => window.print()}>
              <Printer size={15} /> {t("Print")}
            </Button>
          </>
        }
      >
        <div className="rounded-md border border-zinc-200 bg-zinc-100 p-4">
          <InvoiceView order={order} items={items} payments={payments} format={format} />
        </div>
      </Modal>
    </>
  );
}

function Line({ label, value, strong, tone = "default" }: { label: string; value: string; strong?: boolean; tone?: "default" | "good" | "warn" }) {
  const color = tone === "warn" ? "text-amber-600" : tone === "good" ? "text-emerald-600" : "text-zinc-900";
  return (
    <div className="flex justify-between">
      <dt className="text-zinc-600">{label}</dt>
      <dd className={`tabular-nums ${strong ? "font-semibold" : ""} ${color}`}>{value}</dd>
    </div>
  );
}

function AddPaymentCard({ orderId, due, cur, onSaved }: { orderId: number; due: number; cur: string; onSaved: () => void }) {
  const t = useT();
  const toast = useToast();
  const [amount, setAmount] = useState(String(round2(due)));
  const [method, setMethod] = useState<string>("Cash");
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const methodLabel: Record<string, string> = {
    Cash: t("Cash"),
    "Bank Transfer": t("Bank Transfer"),
    Card: t("Card"),
    Cheque: t("Cheque"),
    Other: t("Other"),
  };

  const submit = async () => {
    setBusy(true);
    try {
      await addPayment(orderId, { amount: Number(amount), method, date, notes });
      setNotes("");
      onSaved();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={t("Record payment")}>
      <div className="space-y-3">
        <p className="text-xs text-zinc-500">
          {t("Balance due:")} <span className="font-semibold text-zinc-900">{money(due, cur)}</span>
        </p>
        <Field label={t("Amount received")}>
          <Input type="number" min={0} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("Method")}>
            <Select value={method} onChange={(e) => setMethod(e.target.value)}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {methodLabel[m]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("Date")}>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <Field label={t("Notes")}>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <Button variant="primary" className="w-full" onClick={submit} disabled={busy}>
          {busy ? t("Saving...") : t("Record payment")}
        </Button>
      </div>
    </Card>
  );
}

function PaymentEditModal({ payment, onClose, onSaved }: { payment: Payment; onClose: () => void; onSaved: () => void }) {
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
      await updatePayment(payment.id, { amount: Number(amount), method, date, notes });
      onSaved();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title={t("Edit payment")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("Cancel")}</Button>
          <Button variant="primary" onClick={save} disabled={busy}>
            {busy ? t("Saving...") : t("Save")}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("Amount received")}>
          <Input type="number" min={0} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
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
        <Field label={t("Notes")}>
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
