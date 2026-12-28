import { useEffect, useState, type ChangeEvent } from "react";
import { Button, Field, Input, Modal, Textarea } from "./ui";
import type { Customer } from "../db/types";
import { deleteCustomer, saveCustomer } from "../services/customers";
import { errorText, useToast } from "../lib/toast";
import { useT } from "../lib/i18n";

interface Props {
  open: boolean;
  customer: Customer | null;
  onClose: () => void;
  onSaved: (id: number) => void;
  onDeleted?: () => void;
}

const EMPTY = { name: "", phone: "", company_name: "", address: "", notes: "" };

export function CustomerFormModal({ open, customer, onClose, onSaved, onDeleted }: Props) {
  const t = useT();
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(
      customer
        ? {
            name: customer.name,
            phone: customer.phone ?? "",
            company_name: customer.company_name ?? "",
            address: customer.address ?? "",
            notes: customer.notes ?? "",
          }
        : EMPTY,
    );
  }, [open, customer]);

  const set = (k: keyof typeof EMPTY) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    setBusy(true);
    try {
      const id = await saveCustomer(form, customer?.id);
      toast.success(customer ? t("Customer updated") : t("Customer saved"));
      onSaved(id);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!customer) return;
    if (!window.confirm(t("Delete {name}? This cannot be undone.", { name: customer.name }))) return;
    setBusy(true);
    try {
      await deleteCustomer(customer.id);
      toast.success(t("Customer deleted"));
      onDeleted?.();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title={customer ? t("Edit customer") : t("New customer")}
      onClose={onClose}
      footer={
        <>
          {customer && onDeleted && (
            <Button variant="danger" onClick={remove} disabled={busy} className="me-auto">
              {t("Delete")}
            </Button>
          )}
          <Button onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" onClick={save} disabled={busy || !form.name.trim()}>
            {t("Save customer")}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label={t("Name *")} className="col-span-2">
          <Input value={form.name} onChange={set("name")} autoFocus placeholder={t("Full name")} />
        </Field>
        <Field label={t("Phone")}>
          <Input value={form.phone} onChange={set("phone")} placeholder="03xx-xxxxxxx" />
        </Field>
        <Field label={t("Company")}>
          <Input value={form.company_name} onChange={set("company_name")} />
        </Field>
        <Field label={t("Address")} className="col-span-2">
          <Input value={form.address} onChange={set("address")} />
        </Field>
        <Field label={t("Notes")} className="col-span-2">
          <Textarea value={form.notes} onChange={set("notes")} placeholder={t("Preferences, paper types, terms...")} />
        </Field>
      </div>
    </Modal>
  );
}
