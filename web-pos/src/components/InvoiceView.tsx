import { getSettings, type PrintFormat } from "../lib/settings";
import { money, prettyDate, qty } from "../lib/format";
import { useT } from "../lib/i18n";
import type { Order, OrderItem, Payment } from "../db/types";

/** Printable invoice. Visible on screen only inside the print preview; the print dialog uses the chosen paper size. */
export function InvoiceView({
  order,
  items,
  payments,
  format,
}: {
  order: Order;
  items: OrderItem[];
  payments: Payment[];
  format: PrintFormat;
}) {
  const t = useT();
  const s = getSettings();
  const cur = s.currency;
  const thermal = format === "Thermal";

  return (
    <div className="print-area mx-auto bg-white p-8 text-[13px] text-zinc-900" style={{ width: thermal ? "80mm" : undefined, maxWidth: "100%" }}>
      <style>{`@media print { @page { size: ${thermal ? "80mm auto" : format === "A5" ? "A5" : "A4"}; margin: ${thermal ? "3mm" : "10mm"}; } }`}</style>
      <div className="flex items-start justify-between gap-6 border-b border-zinc-900 pb-4">
        <div>
          <div className="text-lg font-semibold">{s.businessName || "Print Press"}</div>
          {s.businessAddress && <div className="text-xs text-zinc-500">{s.businessAddress}</div>}
          {s.businessPhone && <div className="text-xs text-zinc-500">{s.businessPhone}</div>}
        </div>
        <div className="text-end">
          <div className="text-base font-semibold">{t("INVOICE")}</div>
          <div className="text-xs text-zinc-600">{order.invoice_no}</div>
          <div className="text-xs text-zinc-600">{prettyDate(order.order_date)}</div>
        </div>
      </div>

      <div className="mt-4 text-xs">
        <div className="text-zinc-500">{t("Bill to")}</div>
        <div className="font-medium">{order.customer_name || t("Walk-in customer")}</div>
        {order.customer_phone && <div className="text-zinc-600">{order.customer_phone}</div>}
      </div>

      <table className="mt-4 w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-zinc-300 text-start">
            <th className="py-1.5 font-medium">{t("Item")}</th>
            <th className="py-1.5 text-end font-medium">{t("Qty")}</th>
            <th className="py-1.5 text-end font-medium">{t("Rate")}</th>
            <th className="py-1.5 text-end font-medium">{t("Amount")}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <tr key={it.id} className="border-b border-zinc-100">
              <td className="py-1.5">
                <div>{it.product_name}</div>
                <div className="text-zinc-500">{it.variant_name}</div>
              </td>
              <td className="py-1.5 text-end tabular-nums">{qty(it.qty)}</td>
              <td className="py-1.5 text-end tabular-nums">{it.unit_price.toFixed(2)}</td>
              <td className="py-1.5 text-end tabular-nums">{it.subtotal.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="ms-auto mt-3 w-full max-w-xs space-y-1 text-xs">
        <Row label={t("Total")} value={money(order.total_amount, cur)} />
        {order.discount > 0 && <Row label={t("Discount")} value={`- ${money(order.discount, cur)}`} />}
        <Row label={t("Net amount")} value={money(order.net_amount, cur)} bold />
        <Row label={t("Paid")} value={money(order.paid_amount, cur)} />
        <Row label={t("Balance due")} value={money(order.due_amount, cur)} bold />
      </div>

      {payments.length > 0 && (
        <div className="mt-4 text-xs">
          <div className="font-medium text-zinc-500">{t("Payments")}</div>
          {payments.map((p) => (
            <div key={p.id} className="flex justify-between">
              <span>
                {prettyDate(p.payment_date)} · {p.payment_method}
              </span>
              <span className="tabular-nums">{money(p.amount, cur)}</span>
            </div>
          ))}
        </div>
      )}

      {order.notes && <div className="mt-4 text-xs text-zinc-600">{t("Note:")} {order.notes}</div>}
      <div className="mt-6 text-center text-[11px] text-zinc-400">{t("Thank you for your business.")}</div>
    </div>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? "font-semibold" : ""}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
