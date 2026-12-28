import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { Badge, Button, Card, DataTable, EmptyState, PageHeader } from "../components/ui";
import { DateFilter, initialDateState, type DateState } from "../components/DateFilter";
import { BarChart, DonutChart, HBarChart, LineChart } from "../components/Charts";
import {
  dailyCash,
  dailyCogs,
  dailySales,
  expensesByCategory,
  paymentMethods,
  periodSummary,
  salesByVariant,
  type PeriodSummary,
} from "../services/reports";
import { daysBetween, money, prettyDate, qty, shortDay } from "../lib/format";
import { getSettings } from "../lib/settings";
import { errorText, useToast } from "../lib/toast";
import { useT } from "../lib/i18n";

type VariantRow = { product_name: string; variant_name: string; qty: number; revenue: number; cogs: number };
type ExpenseRow = { name: string; total: number };

interface Trend {
  labels: string[];
  sales: number[];
  cash: number[];
  cogs: number[];
}

export default function Reports() {
  const t = useT();
  const toast = useToast();
  const cur = getSettings().currency;
  const fmt = (n: number) => money(n, cur);
  const [date, setDate] = useState<DateState>(initialDateState("month"));
  const [summary, setSummary] = useState<PeriodSummary | null>(null);
  const [variants, setVariants] = useState<VariantRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [methods, setMethods] = useState<{ name: string; total: number }[]>([]);
  const [trend, setTrend] = useState<Trend>({ labels: [], sales: [], cash: [], cogs: [] });

  useEffect(() => {
    let alive = true;
    const { from, to } = date.range;
    Promise.all([
      periodSummary(from, to),
      salesByVariant(from, to),
      expensesByCategory(from, to),
      paymentMethods(from, to),
      dailySales(from, to),
      dailyCash(from, to),
      dailyCogs(from, to),
    ])
      .then(([s, v, e, pm, sales, cash, cogs]) => {
        if (!alive) return;
        const days = daysBetween(from, to);
        const byDay = (rows: { day: string; total: number }[]) => new Map(rows.map((r) => [r.day, r.total]));
        const sMap = byDay(sales);
        const cMap = byDay(cash);
        const gMap = byDay(cogs);
        setSummary(s);
        setVariants(v);
        setExpenses(e);
        setMethods(pm);
        setTrend({
          labels: days.map(shortDay),
          sales: days.map((d) => sMap.get(d) ?? 0),
          cash: days.map((d) => cMap.get(d) ?? 0),
          cogs: days.map((d) => gMap.get(d) ?? 0),
        });
      })
      .catch((err) => toast.error(errorText(err)));
    return () => {
      alive = false;
    };
  }, [date, toast]);

  const s = summary;
  const label = { week: t("Weekly"), month: t("Monthly"), year: t("Yearly"), custom: t("Custom") }[date.preset];

  return (
    <>
      <PageHeader
        title={t("Reports")}
        description={t("{label} report · {from} to {to}", { label, from: prettyDate(date.range.from), to: prettyDate(date.range.to) })}
        actions={
          <>
            <DateFilter value={date} onChange={setDate} />
            <Button onClick={() => window.print()}>
              <Printer size={15} /> {t("Print")}
            </Button>
          </>
        }
      />

      <div className="print-area space-y-4">
        <div className="grid gap-4 xl:grid-cols-[420px_1fr]">
          <Card title={t("Profit & loss")}>
            <dl className="divide-y divide-zinc-100 text-sm">
              <PL label={t("Total sales (invoiced, after discount)")} value={fmt(s?.sales ?? 0)} />
              <PL label={t("Less: cost of goods sold")} value={`- ${fmt(s?.cogs ?? 0)}`} muted />
              <PL label={t("Gross profit")} value={fmt(s?.grossProfit ?? 0)} strong />
              <PL label={t("Add: other income")} value={fmt(s?.otherIncome ?? 0)} />
              <PL label={t("Less: expenses")} value={`- ${fmt(s?.expenses ?? 0)}`} muted />
              <PL label={t("Net profit")} value={fmt(s?.netProfit ?? 0)} strong tone={(s?.netProfit ?? 0) < 0 ? "bad" : "good"} />
            </dl>
            <div className="mt-5 rounded-md bg-zinc-50 p-3 text-xs text-zinc-600">
              <div className="flex justify-between">
                <span>{t("Cash collected in period")}</span>
                <span className="tabular-nums font-medium text-zinc-900">{fmt(s?.cashCollected ?? 0)}</span>
              </div>
              <div className="mt-1 flex justify-between">
                <span>{t("Pending receivables (udhaar)")}</span>
                <span className="tabular-nums font-medium text-amber-700">{fmt(s?.receivables ?? 0)}</span>
              </div>
            </div>
          </Card>

          <Card title={t("Sales, cost and profit")}>
            <BarChart
              format={fmt}
              items={[
                { label: t("Sales"), value: s?.sales ?? 0, color: "var(--primary)" },
                { label: t("Cost"), value: s?.cogs ?? 0, color: "#7cb4ff" },
                { label: t("Gross profit"), value: s?.grossProfit ?? 0, color: "#2b7fff" },
                { label: t("Net profit"), value: s?.netProfit ?? 0, color: "#8b5cf6" },
              ]}
            />
          </Card>
        </div>

        <Card title={t("Daily sales, cash and cost")}>
          {trend.labels.length === 0 ? (
            <EmptyState>{t("No sales in this period.")}</EmptyState>
          ) : (
            <LineChart
              labels={trend.labels}
              format={fmt}
              height={260}
              series={[
                { name: t("Sales"), color: "var(--primary)", values: trend.sales },
                { name: t("Cash"), color: "#2b7fff", values: trend.cash },
                { name: t("Cost"), color: "#7cb4ff", values: trend.cogs },
              ]}
            />
          )}
        </Card>

        <div className="grid gap-4 xl:grid-cols-2">
          <Card title={t("Top products by revenue")}>
            {variants.length === 0 ? (
              <EmptyState>{t("No sales in this period.")}</EmptyState>
            ) : (
              <HBarChart
                format={fmt}
                items={variants.slice(0, 8).map((v) => ({ label: v.product_name, sub: v.variant_name, value: v.revenue }))}
              />
            )}
          </Card>

          <Card title={t("Expenses by category")}>
            {expenses.length === 0 ? (
              <EmptyState>{t("No expenses in this period.")}</EmptyState>
            ) : (
              <DonutChart slices={expenses.map((e) => ({ label: t(e.name), value: e.total }))} format={fmt} centerLabel={t("Expense")} />
            )}
          </Card>
        </div>

        <Card title={t("Payment methods")}>
          {methods.length === 0 ? (
            <EmptyState>{t("No payments in this period.")}</EmptyState>
          ) : (
            <DonutChart slices={methods.map((m) => ({ label: t(m.name), value: m.total }))} format={fmt} centerLabel={t("Cash")} />
          )}
        </Card>

        <Card title={t("Sales by product")} padded={false}>
          <DataTable<VariantRow>
            rows={variants}
            rowKey={(r) => `${r.product_name}-${r.variant_name}`}
            empty={t("No sales in this period.")}
            columns={[
              { header: t("Product"), cell: (r) => <span className="font-medium text-zinc-900">{r.product_name}</span> },
              { header: t("Variant"), cell: (r) => r.variant_name },
              { header: t("Qty"), align: "right", cell: (r) => qty(r.qty) },
              { header: t("Revenue"), align: "right", cell: (r) => fmt(r.revenue) },
              {
                header: t("Profit"),
                align: "right",
                cell: (r) => <span className={r.revenue - r.cogs < 0 ? "text-red-600" : "text-emerald-600"}>{fmt(r.revenue - r.cogs)}</span>,
              },
            ]}
          />
        </Card>

        <Card title={t("Expenses by category")} padded={false}>
          <DataTable<ExpenseRow>
            rows={expenses}
            rowKey={(r) => r.name}
            empty={t("No expenses in this period.")}
            columns={[
              { header: t("Category"), cell: (r) => <Badge tone="red">{t(r.name)}</Badge> },
              { header: t("Total"), align: "right", cell: (r) => fmt(r.total) },
            ]}
          />
        </Card>
      </div>
    </>
  );
}

function PL({ label, value, strong, muted, tone = "default" }: { label: string; value: string; strong?: boolean; muted?: boolean; tone?: "default" | "good" | "bad" }) {
  const color = tone === "bad" ? "text-red-600" : tone === "good" ? "text-emerald-600" : muted ? "text-zinc-500" : "text-zinc-900";
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <dt className={strong ? "font-semibold text-zinc-900" : "text-zinc-600"}>{label}</dt>
      <dd className={`tabular-nums ${strong ? "font-semibold" : ""} ${color}`}>{value}</dd>
    </div>
  );
}
