import { useEffect, useRef, useState } from "react";
import { Search, UserPlus, X } from "lucide-react";
import type { Customer } from "../db/types";
import { searchCustomers } from "../services/customers";
import { Button, Input } from "./ui";
import { useT } from "../lib/i18n";

interface Props {
  selected: Customer | null;
  onSelect: (c: Customer | null) => void;
  /** Called with the typed text when the user picks "new customer". */
  onNewCustomer: (seedName: string, seedPhone: string) => void;
}

/** Type a name or phone: matching saved customers appear and fill in their details. */
export function CustomerPicker({ selected, onSelect, onNewCustomer }: Props) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Customer[]>([]);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      const rows = await searchCustomers(query).catch(() => []);
      if (active) setResults(rows);
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  if (selected) {
    return (
      <div className="flex items-start justify-between gap-3 rounded-md border border-zinc-200 bg-zinc-50 p-3">
        <div className="min-w-0 text-sm">
          <div className="font-semibold text-zinc-900">{selected.name}</div>
          <div className="text-zinc-500">
            {[selected.phone, selected.company_name].filter(Boolean).join(" · ") || t("No phone or company saved")}
          </div>
          {selected.address && <div className="mt-0.5 text-xs text-zinc-400">{selected.address}</div>}
        </div>
        <Button size="sm" variant="ghost" onClick={() => onSelect(null)} aria-label={t("Remove customer")}>
          <X size={14} />
        </Button>
      </div>
    );
  }

  const trimmed = query.trim();
  const looksLikePhone = /^\+?[\d\s-]+$/.test(trimmed);
  return (
    <div ref={boxRef} className="relative">
      <div className="relative">
        <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-zinc-400" />
        <Input
          value={query}
          placeholder={t("Type customer name or phone")}
          className="ps-9"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
        />
      </div>
      {open && trimmed && (
        <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-zinc-200 bg-white shadow-lg">
          {results.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                onSelect(c);
                setOpen(false);
                setQuery("");
              }}
              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-start text-sm hover:bg-zinc-50"
            >
              <span className="font-medium text-zinc-900">{c.name}</span>
              <span className="text-xs text-zinc-500">{[c.phone, c.company_name].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              onNewCustomer(looksLikePhone ? "" : trimmed, looksLikePhone ? trimmed : "");
              setOpen(false);
            }}
            className="flex w-full items-center gap-2 border-t border-zinc-100 px-3 py-2 text-start text-sm text-zinc-700 hover:bg-zinc-50"
          >
            <UserPlus size={14} /> {t('Add "{name}" as a new customer', { name: trimmed })}
          </button>
        </div>
      )}
    </div>
  );
}
