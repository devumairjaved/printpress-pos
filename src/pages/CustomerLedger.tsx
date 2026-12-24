import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Pencil } from "lucide-react";
import { Badge, Button, Card, DataTable, KpiCard, PageHeader, statusTone } from "../components/ui";
import { CustomerFormModal } from "../components/CustomerForm";
import { customerLedger, type Ledger } from "../services/customers";
import type { Customer, Order, Payment } from "../db/types";
import { money, prettyDate } from "../lib/format";
import { getSettings } from "../lib/settings";
import { errorText, useToast } from "../lib/toast";
import { useT } from "../lib/i18n";

export default function CustomerLedger() {
  const t = useT();
  const { id } = useParams();
  const customerId = Number(id);
  const toast = useToast();
  const navigate = useNavigate();
  const cur = getSettings().currency;
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setLedger(await customerLedger(customerId));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [customerId, toast]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <div className="text-sm text-zinc-500">{t("Loading...")}</div>;
  if (!ledger) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-zinc-600">{t("Customer not found.")}</p>
        <Link to="/customers" className="text-sm font-medium underline">
          {t("Back to customers")}
        </Link>
      </div>
    );
  }

  const c: Customer = ledger.customer;

  return (
    <>
      <div className="mb-4 text-sm">
        <Link to="/customers" className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-900">
          <ArrowLeft size={14} className="rtl:rotate-180" /> {t("Customers")}
        </Link>
      </div>
      <PageHeader
        title={c.name}
        description={[c.phone, c.company_name, c.address].filter(Boolean).join(" · ") || t("No contact details saved")}
        actions={
          <Button onClick={() => setEditOpen(true)}>
            <Pencil size={14} /> {t("Edit details")}
          </Button>
        }
      />

      {c.notes && <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{c.notes}</div>}

      <div className="grid grid-cols-3 gap-4">
        <KpiCard label={t("Total billed")} value={money(ledger.billed, cur)} hint={t("{count} invoices", { count: ledger.orders.length })} />
        <KpiCard label={t("Total paid")} value={money(ledger.paid, cur)} tone="good" />
        <KpiCard label={t("Pending balance (udhaar)")} value={money(ledger.pending, cur)} tone={ledger.pending > 0 ? "warn" : "default"} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Card title={t("Invoices")} padded={false}>
          <DataTable<Order>
            rows={ledger.orders}
            rowKey={(o) => o.id}
            onRowClick={(o) => navigate(`/orders/${o.id}`)}
            empty={t("No invoices for this customer.")}
            columns={[
              { header: t("Invoice"), cell: (o) => <span className="font-medium text-zinc-900">{o.invoice_no}</span> },
              { header: t("Date"), cell: (o) => prettyDate(o.order_date) },
              { header: t("Net"), align: "right", cell: (o) => money(o.net_amount, cur) },
              { header: t("Due"), align: "right", cell: (o) => money(o.due_amount, cur) },
              { header: t("Status"), cell: (o) => <Badge tone={statusTone(o.status)}>{t(o.status)}</Badge> },
            ]}
          />
        </Card>

        <Card title={t("Payments")} padded={false}>
          <DataTable<Payment>
            rows={ledger.payments}
            rowKey={(p) => p.id}
            empty={t("No payments received yet.")}
            columns={[
              { header: t("Date"), cell: (p) => prettyDate(p.payment_date) },
              { header: t("Invoice"), cell: (p) => p.invoice_no ?? "-" },
              { header: t("Method"), cell: (p) => p.payment_method },
              { header: t("Amount"), align: "right", cell: (p) => money(p.amount, cur) },
            ]}
          />
        </Card>
      </div>

      <CustomerFormModal
        open={editOpen}
        customer={c}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          setEditOpen(false);
          load();
        }}
        onDeleted={() => navigate("/customers")}
      />
    </>
  );
}
