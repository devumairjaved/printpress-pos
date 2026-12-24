import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Pencil, Plus, Search } from "lucide-react";
import { Button, Card, DataTable, EmptyState, Input, PageHeader } from "../components/ui";
import { CustomerFormModal } from "../components/CustomerForm";
import { listCustomers } from "../services/customers";
import type { Customer, CustomerRow } from "../db/types";
import { money } from "../lib/format";
import { getSettings } from "../lib/settings";
import { errorText, useToast } from "../lib/toast";
import { useT } from "../lib/i18n";

export default function Customers() {
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const cur = getSettings().currency;
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<CustomerRow[]>([]);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const load = useCallback(() => {
    listCustomers(query)
      .then(setRows)
      .catch((e) => toast.error(errorText(e)));
  }, [query, toast]);

  useEffect(() => {
    const timer = window.setTimeout(load, 150);
    return () => window.clearTimeout(timer);
  }, [load]);

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const totalPending = rows.reduce((s, r) => s + r.pending, 0);

  return (
    <>
      <PageHeader
        title={t("Customers (Khata)")}
        description={t("Saved customers and what each one owes you. Click a row for the full ledger.")}
        actions={
          <Button variant="primary" onClick={openNew}>
            <Plus size={15} /> {t("New customer")}
          </Button>
        }
      />

      <div className="mb-4 grid grid-cols-3 gap-4">
        <Stat label={t("Customers")} value={String(rows.length)} />
        <Stat label={t("Total billed")} value={money(rows.reduce((s, r) => s + r.billed, 0), cur)} />
        <Stat label={t("Total pending (udhaar)")} value={money(totalPending, cur)} warn={totalPending > 0} />
      </div>

      <Card padded={false}>
        <div className="border-b border-zinc-100 p-4">
          <div className="relative w-96 max-w-full">
            <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <Input className="ps-9" placeholder={t("Search name, phone or company")} value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </div>
        <DataTable<CustomerRow>
          rows={rows}
          rowKey={(c) => c.id}
          onRowClick={(c) => navigate(`/customers/${c.id}`)}
          empty={query ? t("No customers match your search.") : t("No customers yet. Add one, or create one from a sale.")}
          columns={[
            { header: t("Name"), cell: (c) => <span className="font-medium text-zinc-900">{c.name}</span> },
            { header: t("Phone"), cell: (c) => c.phone || <span className="text-zinc-300">-</span> },
            { header: t("Company"), cell: (c) => c.company_name || <span className="text-zinc-300">-</span> },
            { header: t("Total billed"), align: "right", cell: (c) => money(c.billed, cur) },
            {
              header: t("Pending"),
              align: "right",
              cell: (c) => <span className={c.pending > 0 ? "font-medium text-amber-600" : "text-zinc-400"}>{money(c.pending, cur)}</span>,
            },
            {
              header: "",
              align: "right",
              cell: (c) => (
                <button
                  type="button"
                  className="rounded p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900"
                  aria-label={t("Edit {name}", { name: c.name })}
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditing(c);
                    setFormOpen(true);
                  }}
                >
                  <Pencil size={14} />
                </button>
              ),
            },
          ]}
        />
        {rows.length === 0 && !query && (
          <div className="p-4">
            <EmptyState>{t("Customers saved here appear in the New Order search.")}</EmptyState>
          </div>
        )}
      </Card>

      <CustomerFormModal
        open={formOpen}
        customer={editing}
        onClose={() => setFormOpen(false)}
        onSaved={(id) => {
          setFormOpen(false);
          load();
          if (!editing) navigate(`/customers/${id}`);
        }}
        onDeleted={() => {
          setFormOpen(false);
          load();
        }}
      />
    </>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4">
      <div className="text-xs font-medium text-zinc-500">{label}</div>
      <div className={`mt-1 text-lg font-semibold tabular-nums ${warn ? "text-amber-600" : "text-zinc-900"}`}>{value}</div>
    </div>
  );
}
