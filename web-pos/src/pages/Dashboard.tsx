import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, Banknote, BarChart3, Boxes, Receipt, TrendingUp, Wallet } from "lucide-react";
import { Badge, Button, Card, DataTable, EmptyState, KpiCard, PageHeader, Tabs, statusTone } from "../components/ui";
import { DonutChart, HBarChart, LineChart } from "../components/Charts";
import { dailyCash, dailySales, paymentMethods, periodSummary, salesByVariant, type PeriodSummary } from "../services/reports";
import { listLowStock } from "../services/stock";
import { listOrders } from "../services/orders";
import { daysBetween, money, prettyDate, presetRange, qty, shortDay, type DateRange, type Preset } from "../lib/format";
import { getSettings } from "../lib/settings";
import { useT } from "../lib/i18n";
import type { Order, Variant } from "../db/types";
import { errorText, useToast } from "../lib/toast";

interface Trend {
  labels: string[];
  sales: number[];
  cash: number[];
}

export default function Dashboard() {
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const [preset, setPreset] = useState<Preset>("month");
  const [range, setRange] = useState<DateRange>(presetRange("month"));
  const [summary, setSummary] = useState<PeriodSummary | null>(null);
  const [trend, setTrend] = useState<Trend>({ labels: [], sales: [], cash: [] });
  const [methods, setMethods] = useState<{ name: string; total: number }[]>([]);
  const [topProducts, setTopProducts] = useState<{ label: string; sub: string; value: number }[]>([]);
  const [low, setLow] = useState<Variant[]>([]);
  const [recent, setRecent] = useState<Order[]>([]);
  const cur = getSettings().currency;
  const fmt = (n: number) => money(n, cur);

  useEffect(() => {
    let alive = true;
    const { from, to } = range;
    Promise.all([
      periodSummary(from, to),
      dailySales(from, to),
      dailyCash(from, to),
      paymentMethods(from, to),
      salesByVariant(from, to),
      listLowStock(),
      listOrders({ from, to }),
    ])
      .then(([s, sales, cash, pm, variants, lo, orders]) => {
        if (!alive) return;
        const days = daysBetween(from, to);
        const salesMap = new Map(sales.map((r) => [r.day, r.total]));
        const cashMap = new Map(cash.map((r) => [r.day, r.total]));
        setSummary(s);
        setTrend({
          labels: days.map(shortDay),
          sales: days.map((d) => salesMap.get(d) ?? 0),
          cash: days.map((d) => cashMap.get(d) ?? 0),
        });
        setMethods(pm);
        setTopProducts(
          variants.slice(0, 6).map((v) => ({ label: v.product_name, sub: v.variant_name, value: v.revenue })),
        );
        setLow(lo);
        setRecent(orders.slice(0, 8));
      })
      .catch((e) => toast.error(errorText(e)));
    return () => {
      alive = false;
    };
  }, [range, toast]);

  const pick = (p: Preset) => {
    setPreset(p);
    if (p !== "custom") setRange(presetRange(p));
  };

  const periodName = { week: t("Last 7 days"), month: t("This month"), year: t("This year"), custom: t("Custom") }[preset];

  return (
    <>
      <PageHeader
        title={t("Dashboard")}
        description={t("{period} · {from} to {to}", { period: periodName, from: prettyDate(range.from), to: prettyDate(range.to) })}
        actions={
          <>
            <Tabs
              value={preset}
              onChange={pick}
              items={[
                { value: "week", label: t("Weekly") },
                { value: "month", label: t("Monthly") },
                { value: "year", label: t("Yearly") },
              ]}
            />
            <Button variant="primary" onClick={() => navigate("/pos")}>
              {t("New order")}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">
        <KpiCard label={t("Total sales")} value={fmt(summary?.sales ?? 0)} hint={t("Invoiced, after discount")} icon={<Receipt size={16} />} accent="blue" />
        <KpiCard label={t("Cash collected")} value={fmt(summary?.cashCollected ?? 0)} hint={t("Payments received")} icon={<Banknote size={16} />} accent="emerald" />
        <KpiCard
          label={t("Pending receivables")}
          value={fmt(summary?.receivables ?? 0)}
          hint={t("Udhaar still owed")}
          icon={<Wallet size={16} />}
          accent={(summary?.receivables ?? 0) > 0 ? "amber" : "emerald"}
        />
        <KpiCard label={t("Gross profit")} value={fmt(summary?.grossProfit ?? 0)} hint={t("Sales minus cost of goods")} icon={<TrendingUp size={16} />} accent="violet" />
        <KpiCard
          label={t("Net profit")}
          value={fmt(summary?.netProfit ?? 0)}
          hint={t("Gross + other income - expenses")}
          icon={<BarChart3 size={16} />}
          accent={(summary?.netProfit ?? 0) < 0 ? "rose" : "blue"}
        />
        <KpiCard label={t("Low stock items")} value={String(low.length)} hint={t("At or below alert level")} icon={<Boxes size={16} />} accent={low.length ? "rose" : "cyan"} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card title={t("Sales and cash by day")} className="xl:col-span-2">
          {trend.labels.length === 0 ? (
            <EmptyState>{t("No sales in this period.")}</EmptyState>
          ) : (
            <LineChart
              labels={trend.labels}
              format={fmt}
              series={[
                { name: t("Sales"), color: "var(--primary)", values: trend.sales },
                { name: t("Cash"), color: "#155dfc", values: trend.cash },
              ]}
            />
          )}
        </Card>

        <Card title={t("Payment methods")}>
          {methods.length === 0 ? (
            <EmptyState>{t("No payments in this period.")}</EmptyState>
          ) : (
            <DonutChart
              slices={methods.map((m) => ({ label: t(m.name), value: m.total }))}
              format={fmt}
              centerLabel={t("Cash")}
            />
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card title={t("Top products by revenue")} className="xl:col-span-2">
          {topProducts.length === 0 ? <EmptyState>{t("No sales in this period.")}</EmptyState> : <HBarChart items={topProducts} format={fmt} />}
        </Card>

        <Card
          title={t("Low stock")}
          action={
            <Link to="/stock" className="text-xs font-medium text-zinc-500 hover:text-zinc-900">
              {t("Manage")}
            </Link>
          }
        >
          {low.length === 0 ? (
            <div className="text-sm text-zinc-500">{t("Everything is above its alert level.")}</div>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {low.slice(0, 7).map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 truncate font-medium text-zinc-900">
                      <AlertTriangle size={13} className="shrink-0 text-red-500" />
                      {v.product_name} · {v.variant_name}
                    </div>
                    <div className="text-xs text-zinc-500">{t("Alert at {qty}", { qty: qty(v.low_stock_alert) })}</div>
                  </div>
                  <Badge tone="red">{t("{qty} left", { qty: qty(v.stock_qty) })}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title={t("Recent invoices")} padded={false} className="mt-4">
        <DataTable<Order>
          rowKey={(o) => o.id}
          onRowClick={(o) => navigate(`/orders/${o.id}`)}
          empty={t("No invoices in this period.")}
          rows={recent}
          columns={[
            { header: t("Invoice"), cell: (o) => <span className="font-medium text-zinc-900">{o.invoice_no}</span> },
            { header: t("Customer"), cell: (o) => o.customer_name || t("Walk-in") },
            { header: t("Date"), cell: (o) => prettyDate(o.order_date) },
            { header: t("Net"), align: "right", cell: (o) => fmt(o.net_amount) },
            { header: t("Due"), align: "right", cell: (o) => fmt(o.due_amount) },
            { header: t("Status"), cell: (o) => <Badge tone={statusTone(o.status)}>{t(o.status)}</Badge> },
          ]}
        />
      </Card>
    </>
  );
}
