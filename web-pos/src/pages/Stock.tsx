import { useCallback, useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Badge, Button, Card, DataTable, Field, Input, Modal, PageHeader, Select, Tabs, Textarea } from "../components/ui";
import type { Movement, Variant } from "../db/types";
import { adjustStock, ADD_REASONS, DEDUCT_REASONS, listLowStock, listMovements, listStockLevels } from "../services/stock";
import { prettyDateTime, qty } from "../lib/format";
import { errorText, useToast } from "../lib/toast";
import { useT } from "../lib/i18n";

type View = "levels" | "movements" | "low";

export default function Stock() {
  const t = useT();
  const toast = useToast();
  const [view, setView] = useState<View>("levels");
  const [levels, setLevels] = useState<Variant[]>([]);
  const [low, setLow] = useState<Variant[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [target, setTarget] = useState<{ variant: Variant; mode: "add" | "remove" } | null>(null);

  const load = useCallback(async () => {
    try {
      const [l, lo, m] = await Promise.all([listStockLevels(), listLowStock(), listMovements()]);
      setLevels(l);
      setLow(lo);
      setMovements(m);
    } catch (e) {
      toast.error(errorText(e));
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const adjustButtons = (v: Variant) => (
    <div className="flex justify-end gap-1.5">
      <Button size="sm" onClick={() => setTarget({ variant: v, mode: "add" })}>
        <Plus size={13} /> {t("Add")}
      </Button>
      <Button size="sm" onClick={() => setTarget({ variant: v, mode: "remove" })}>
        <Minus size={13} /> {t("Remove")}
      </Button>
    </div>
  );

  return (
    <>
      <PageHeader
        title={t("Stock")}
        description={t("Stock goes down automatically when an invoice is saved. Use this page for restocks and damaged or wasted items.")}
      />

      <div className="mb-4">
        <Tabs<View>
          value={view}
          onChange={setView}
          items={[
            { value: "levels", label: t("Stock levels"), count: levels.length },
            { value: "low", label: t("Low stock"), count: low.length },
            { value: "movements", label: t("Movement log") },
          ]}
        />
      </div>

      {view === "levels" && (
        <Card padded={false}>
          <DataTable<Variant>
            rows={levels}
            rowKey={(v) => v.id}
            empty={t("No variants yet. Add products and variants first.")}
            columns={[
              { header: t("Product"), cell: (v) => <span className="font-medium text-zinc-900">{v.product_name}</span> },
              { header: t("Variant"), cell: (v) => v.variant_name },
              { header: t("SKU"), cell: (v) => v.sku || <span className="text-zinc-300">-</span> },
              { header: t("Stock"), align: "right", cell: (v) => <span className="font-semibold tabular-nums">{qty(v.stock_qty)}</span> },
              { header: t("Alert at"), align: "right", cell: (v) => qty(v.low_stock_alert) },
              {
                header: t("Status"),
                cell: (v) =>
                  v.low_stock_alert > 0 && v.stock_qty <= v.low_stock_alert ? <Badge tone="red">{t("Low")}</Badge> : <Badge tone="green">{t("OK")}</Badge>,
              },
              { header: "", align: "right", cell: adjustButtons },
            ]}
          />
        </Card>
      )}

      {view === "low" && (
        <Card padded={false}>
          <DataTable<Variant>
            rows={low}
            rowKey={(v) => v.id}
            empty={t("Nothing is at or below its alert level.")}
            columns={[
              { header: t("Product"), cell: (v) => <span className="font-medium text-zinc-900">{v.product_name}</span> },
              { header: t("Variant"), cell: (v) => v.variant_name },
              { header: t("Stock"), align: "right", cell: (v) => <Badge tone="red">{qty(v.stock_qty)}</Badge> },
              { header: t("Alert at"), align: "right", cell: (v) => qty(v.low_stock_alert) },
              { header: "", align: "right", cell: adjustButtons },
            ]}
          />
        </Card>
      )}

      {view === "movements" && (
        <Card padded={false}>
          <DataTable<Movement>
            rows={movements}
            rowKey={(m) => m.id}
            empty={t("No stock movements yet.")}
            columns={[
              { header: t("When"), cell: (m) => <span className="whitespace-nowrap text-zinc-500">{prettyDateTime(m.created_at)}</span> },
              { header: t("Item"), cell: (m) => <span>{m.product_name} · {m.variant_name}</span> },
              {
                header: t("Change"),
                align: "right",
                cell: (m) => (
                  <span className={`font-semibold tabular-nums ${m.change_qty < 0 ? "text-red-600" : "text-emerald-600"}`}>
                    {m.change_qty > 0 ? "+" : ""}
                    {qty(m.change_qty)}
                  </span>
                ),
              },
              { header: t("Reason"), cell: (m) => <Badge tone={m.reason === "Sale" ? "blue" : "zinc"}>{t(m.reason)}</Badge> },
              { header: t("Notes"), cell: (m) => <span className="text-zinc-500">{m.notes ?? ""}</span> },
            ]}
          />
        </Card>
      )}

      <AdjustModal
        target={target}
        onClose={() => setTarget(null)}
        onSaved={async () => {
          setTarget(null);
          toast.success(t("Stock updated"));
          await load();
        }}
      />
    </>
  );
}

function AdjustModal({
  target,
  onClose,
  onSaved,
}: {
  target: { variant: Variant; mode: "add" | "remove" } | null;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const t = useT();
  const toast = useToast();
  const [qtyText, setQtyText] = useState("");
  const [reason, setReason] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const mode = target?.mode ?? "add";
  const reasons: readonly string[] = mode === "add" ? ADD_REASONS : DEDUCT_REASONS;

  useEffect(() => {
    if (!target) return;
    setQtyText("");
    setNotes("");
    setReason(target.mode === "add" ? "Restock" : "Damaged");
  }, [target]);

  const save = async () => {
    if (!target) return;
    const n = Math.abs(Number(qtyText));
    setBusy(true);
    try {
      await adjustStock({ variant_id: target.variant.id, change: mode === "add" ? n : -n, reason, notes });
      await onSaved();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!target}
      title={target ? `${mode === "add" ? t("Add stock") : t("Remove stock")} · ${target.variant.product_name} · ${target.variant.variant_name}` : ""}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" onClick={save} disabled={busy || !(Number(qtyText) > 0)}>
            {mode === "add" ? t("Add to stock") : t("Remove from stock")}
          </Button>
        </>
      }
    >
      {target && (
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2 rounded-md bg-zinc-50 px-3 py-2 text-sm text-zinc-600">
            {t("Current stock:")} <span className="font-semibold text-zinc-900">{qty(target.variant.stock_qty)}</span>
          </div>
          <Field label={t("Quantity")}>
            <Input autoFocus type="number" min={0} step="any" value={qtyText} onChange={(e) => setQtyText(e.target.value)} />
          </Field>
          <Field label={t("Reason")}>
            <Select value={reason} onChange={(e) => setReason(e.target.value)}>
              {reasons.map((r) => (
                <option key={r} value={r}>
                  {t(r)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("Notes")} className="col-span-2">
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("Supplier, batch, what was damaged...")} />
          </Field>
        </div>
      )}
    </Modal>
  );
}
