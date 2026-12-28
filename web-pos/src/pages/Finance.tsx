import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Badge, Button, Card, DataTable, Field, Input, Modal, PageHeader, Select, Tabs, Textarea } from "../components/ui";
import { DateFilter, initialDateState, type DateState } from "../components/DateFilter";
import type { Category, Transaction, TxType } from "../db/types";
import { addTransaction, deleteCategory, deleteTransaction, listCategories, listTransactions, saveCategory, SALES_CATEGORY_NAME } from "../services/finance";
import { money, prettyDate, today } from "../lib/format";
import { getSettings } from "../lib/settings";
import { errorText, useToast } from "../lib/toast";
import { useT } from "../lib/i18n";

type View = "transactions" | "categories";

export default function Finance() {
  const t = useT();
  const toast = useToast();
  const cur = getSettings().currency;
  const [view, setView] = useState<View>("transactions");
  const [date, setDate] = useState<DateState>(initialDateState("month"));
  const [type, setType] = useState<TxType | "">("");
  const [rows, setRows] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [catModal, setCatModal] = useState<{ open: boolean; cat: Category | null }>({ open: false, cat: null });

  const load = useCallback(async () => {
    try {
      const [tx, c] = await Promise.all([listTransactions({ from: date.range.from, to: date.range.to, type }), listCategories()]);
      setRows(tx);
      setCategories(c);
    } catch (e) {
      toast.error(errorText(e));
    }
  }, [date, type, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const income = rows.filter((r) => r.type === "income").reduce((s, r) => s + r.amount, 0);
  const expense = rows.filter((r) => r.type === "expense").reduce((s, r) => s + r.amount, 0);

  const removeTx = async (tx: Transaction) => {
    if (!window.confirm(t("Delete this entry?"))) return;
    try {
      await deleteTransaction(tx.id);
      toast.success(t("Entry deleted"));
      await load();
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  const removeCat = async (c: Category) => {
    if (!window.confirm(t('Delete category "{name}"?', { name: t(c.name) }))) return;
    try {
      await deleteCategory(c.id);
      toast.success(t("Category deleted"));
      await load();
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  return (
    <>
      <PageHeader
        title={t("Finance")}
        description={t("Record income and expenses that are not tied to an invoice. Invoice payments are recorded automatically.")}
        actions={
          view === "transactions" ? (
            <Button variant="primary" onClick={() => setAddOpen(true)}>
              <Plus size={15} /> {t("Add entry")}
            </Button>
          ) : (
            <Button variant="primary" onClick={() => setCatModal({ open: true, cat: null })}>
              <Plus size={15} /> {t("New category")}
            </Button>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs<View>
          value={view}
          onChange={setView}
          items={[
            { value: "transactions", label: t("Transactions") },
            { value: "categories", label: t("Categories"), count: categories.length },
          ]}
        />
        {view === "transactions" && <DateFilter value={date} onChange={setDate} />}
      </div>

      {view === "transactions" && (
        <>
          <div className="mb-4 grid grid-cols-3 gap-4">
            <Stat label={t("Income in view")} value={money(income, cur)} tone="good" />
            <Stat label={t("Expenses in view")} value={money(expense, cur)} tone="bad" />
            <Stat label={t("Net in view")} value={money(income - expense, cur)} />
          </div>
          <Card padded={false}>
            <div className="flex items-center gap-3 border-b border-zinc-100 p-4">
              <Select className="w-40" value={type} onChange={(e) => setType(e.target.value as TxType | "")}>
                <option value="">{t("All types")}</option>
                <option value="income">{t("Income")}</option>
                <option value="expense">{t("Expense")}</option>
              </Select>
            </div>
            <DataTable<Transaction>
              rows={rows}
              rowKey={(tx) => tx.id}
              empty={t("No transactions in this period.")}
              columns={[
                { header: t("Date"), cell: (tx) => prettyDate(tx.transaction_date) },
                { header: t("Category"), cell: (tx) => t(tx.category_name ?? "") },
                {
                  header: t("Description"),
                  cell: (tx) => <span className="text-zinc-600">{tx.description || (tx.invoice_no ? t("Invoice {no}", { no: tx.invoice_no }) : "")}</span>,
                },
                {
                  header: t("Type"),
                  cell: (tx) => <Badge tone={tx.type === "income" ? "green" : "red"}>{tx.type === "income" ? t("Income") : t("Expense")}</Badge>,
                },
                {
                  header: t("Amount"),
                  align: "right",
                  cell: (tx) => (
                    <span className={`font-medium tabular-nums ${tx.type === "income" ? "text-emerald-600" : "text-red-600"}`}>{money(tx.amount, cur)}</span>
                  ),
                },
                {
                  header: "",
                  align: "right",
                  cell: (tx) =>
                    tx.reference_order_id ? null : (
                      <button type="button" className="rounded p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600" aria-label={t("Delete entry")} onClick={() => removeTx(tx)}>
                        <Trash2 size={14} />
                      </button>
                    ),
                },
              ]}
            />
          </Card>
        </>
      )}

      {view === "categories" && (
        <Card padded={false}>
          <DataTable<Category>
            rows={categories}
            rowKey={(c) => c.id}
            columns={[
              { header: t("Name"), cell: (c) => <span className="font-medium text-zinc-900">{t(c.name)}</span> },
              {
                header: t("Type"),
                cell: (c) => <Badge tone={c.type === "income" ? "green" : "red"}>{c.type === "income" ? t("Income") : t("Expense")}</Badge>,
              },
              {
                header: t("Note"),
                cell: (c) => (c.name === SALES_CATEGORY_NAME ? <span className="text-xs text-zinc-500">{t("Used for invoice payments")}</span> : null),
              },
              {
                header: "",
                align: "right",
                cell: (c) =>
                  c.name === SALES_CATEGORY_NAME ? null : (
                    <div className="flex justify-end gap-1">
                      <button type="button" className="rounded p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900" aria-label={t("Edit category")} onClick={() => setCatModal({ open: true, cat: c })}>
                        <Pencil size={14} />
                      </button>
                      <button type="button" className="rounded p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600" aria-label={t("Delete category")} onClick={() => removeCat(c)}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ),
              },
            ]}
          />
        </Card>
      )}

      <AddEntryModal
        open={addOpen}
        categories={categories}
        onClose={() => setAddOpen(false)}
        onSaved={async () => {
          setAddOpen(false);
          toast.success(t("Entry saved"));
          await load();
        }}
      />

      <CategoryModal
        open={catModal.open}
        cat={catModal.cat}
        onClose={() => setCatModal({ open: false, cat: null })}
        onSaved={async () => {
          setCatModal({ open: false, cat: null });
          toast.success(t("Category saved"));
          await load();
        }}
      />
    </>
  );
}

function Stat({ label, value, tone = "default" }: { label: string; value: string; tone?: "default" | "good" | "bad" }) {
  const color = tone === "good" ? "text-emerald-600" : tone === "bad" ? "text-red-600" : "text-zinc-900";
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4">
      <div className="text-xs font-medium text-zinc-500">{label}</div>
      <div className={`mt-1 text-lg font-semibold tabular-nums ${color}`}>{value}</div>
    </div>
  );
}

function AddEntryModal({
  open,
  categories,
  onClose,
  onSaved,
}: {
  open: boolean;
  categories: Category[];
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const t = useT();
  const toast = useToast();
  const [type, setType] = useState<TxType>("expense");
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  const options = categories.filter((c) => c.type === type);

  useEffect(() => {
    if (!open) return;
    setAmount("");
    setDescription("");
    setDate(today());
    setType("expense");
  }, [open]);

  useEffect(() => {
    const first = categories.find((c) => c.type === type);
    setCategoryId(first ? String(first.id) : "");
  }, [type, categories]);

  const save = async () => {
    setBusy(true);
    try {
      await addTransaction({ type, category_id: Number(categoryId), amount: Number(amount), date, description });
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
      title={t("Add income or expense")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" onClick={save} disabled={busy || !(Number(amount) > 0) || !categoryId}>
            {t("Save entry")}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label={t("Type")} className="col-span-2">
          <Tabs<TxType>
            value={type}
            onChange={setType}
            items={[
              { value: "income", label: t("Income") },
              { value: "expense", label: t("Expense") },
            ]}
          />
        </Field>
        <Field label={t("Category")}>
          <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {t(c.name)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("Amount")}>
          <Input type="number" min={0} step="any" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label={t("Date")}>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t("Description")} className="col-span-2">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("e.g. Shop rent for December")} />
        </Field>
      </div>
    </Modal>
  );
}

function CategoryModal({
  open,
  cat,
  onClose,
  onSaved,
}: {
  open: boolean;
  cat: Category | null;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const t = useT();
  const toast = useToast();
  const [name, setName] = useState("");
  const [type, setType] = useState<TxType>("expense");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(cat?.name ?? "");
    setType(cat?.type ?? "expense");
  }, [open, cat]);

  const save = async () => {
    setBusy(true);
    try {
      await saveCategory({ name, type }, cat?.id);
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
      title={cat ? t("Edit category") : t("New category")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" onClick={save} disabled={busy || !name.trim()}>
            {t("Save category")}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label={t("Name *")} className="col-span-2">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t("e.g. Ink & toner")} />
        </Field>
        <Field label={t("Type")} className="col-span-2">
          <Tabs<TxType>
            value={type}
            onChange={setType}
            items={[
              { value: "income", label: t("Income") },
              { value: "expense", label: t("Expense") },
            ]}
          />
        </Field>
      </div>
    </Modal>
  );
}
