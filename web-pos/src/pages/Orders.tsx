import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge, Card, DataTable, Input, PageHeader, Select, statusTone } from "../components/ui";
import { DateFilter, initialDateState, type DateState } from "../components/DateFilter";
import { listOrders } from "../services/orders";
import type { Order, OrderStatus } from "../db/types";
import { money, prettyDate } from "../lib/format";
import { getSettings } from "../lib/settings";
import { errorText, useToast } from "../lib/toast";
import { useT } from "../lib/i18n";

export default function Orders() {
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const cur = getSettings().currency;
  const [date, setDate] = useState<DateState>(initialDateState("month"));
  const [status, setStatus] = useState<OrderStatus | "">("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<Order[]>([]);

  useEffect(() => {
    let alive = true;
    listOrders({ from: date.range.from, to: date.range.to, status, search })
      .then((r) => alive && setRows(r))
      .catch((e) => toast.error(errorText(e)));
    return () => {
      alive = false;
    };
  }, [date, status, search, toast]);

  const totals = useMemo(
    () =>
      rows.reduce(
        (a, o) => ({ net: a.net + o.net_amount, paid: a.paid + o.paid_amount, due: a.due + o.due_amount }),
        { net: 0, paid: 0, due: 0 },
      ),
    [rows],
  );

  return (
    <>
      <PageHeader
        title={t("Orders & invoices")}
        description={t("All invoices, newest first. Open one to take a payment or print it.")}
        actions={<DateFilter value={date} onChange={setDate} />}
      />

      <div className="mb-4 grid grid-cols-3 gap-4">
        <Stat label={t("Invoiced")} value={money(totals.net, cur)} />
        <Stat label={t("Received")} value={money(totals.paid, cur)} />
        <Stat label={t("Outstanding")} value={money(totals.due, cur)} />
      </div>

      <Card padded={false}>
        <div className="flex flex-wrap items-center gap-3 border-b border-zinc-100 p-4">
          <Input placeholder={t("Search invoice no., customer or phone")} className="w-72" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Select className="w-40" value={status} onChange={(e) => setStatus(e.target.value as OrderStatus | "")}>
            <option value="">{t("All statuses")}</option>
            <option value="Paid">{t("Paid")}</option>
            <option value="Partial">{t("Partial")}</option>
            <option value="Unpaid">{t("Unpaid")}</option>
          </Select>
        </div>
        <DataTable<Order>
          rows={rows}
          rowKey={(o) => o.id}
          onRowClick={(o) => navigate(`/orders/${o.id}`)}
          empty={t("No invoices match these filters.")}
          columns={[
            { header: t("Invoice"), cell: (o) => <span className="font-medium text-zinc-900">{o.invoice_no}</span> },
            { header: t("Date"), cell: (o) => prettyDate(o.order_date) },
            {
              header: t("Customer"),
              cell: (o) => (
                <span>
                  {o.customer_name || t("Walk-in")}
                  {o.customer_phone ? <span className="text-zinc-400"> · {o.customer_phone}</span> : null}
                </span>
              ),
            },
            { header: t("Net"), align: "right", cell: (o) => money(o.net_amount, cur) },
            { header: t("Paid"), align: "right", cell: (o) => money(o.paid_amount, cur) },
            {
              header: t("Due"),
              align: "right",
              cell: (o) => <span className={o.due_amount > 0 ? "font-medium text-amber-600" : ""}>{money(o.due_amount, cur)}</span>,
            },
            { header: t("Status"), cell: (o) => <Badge tone={statusTone(o.status)}>{t(o.status)}</Badge> },
          ]}
        />
      </Card>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4">
      <div className="text-xs font-medium text-zinc-500">{label}</div>
      <div className="mt-1 text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}
