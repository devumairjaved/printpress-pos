import { useEffect, useState } from "react";
import { Check, Download, FileSpreadsheet, FolderOpen, Save } from "lucide-react";
import { Button, Card, Field, Input, PageHeader, Select, Textarea } from "../components/ui";
import { getPaths, type AppPaths } from "../db/client";
import { exportCsvBackup, exportExcelBackup, openBackupsFolder } from "../services/backup";
import { DEFAULT_PRIMARY, getSettings, saveSettings, type AppSettings, type Language, type PrintFormat } from "../lib/settings";
import { applyPrimary, isHex, PRESET_COLORS } from "../lib/theme";
import { errorText, useToast } from "../lib/toast";
import { useLang, useT } from "../lib/i18n";

export default function Settings() {
  const t = useT();
  const { lang, setLanguage } = useLang();
  const toast = useToast();
  const [form, setForm] = useState<AppSettings>(getSettings());
  const [paths, setPaths] = useState<AppPaths | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [customHex, setCustomHex] = useState(getSettings().primaryColor);

  useEffect(() => {
    getPaths().then(setPaths).catch(() => setPaths(null));
  }, []);

  const set = <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => setForm((f) => ({ ...f, [k]: v }));

  const saveProfile = () => {
    saveSettings({
      businessName: form.businessName.trim() || "Print Press",
      businessPhone: form.businessPhone.trim(),
      businessAddress: form.businessAddress.trim(),
      currency: form.currency.trim() || "Rs",
      printFormat: form.printFormat,
      autoBackupOnClose: form.autoBackupOnClose,
    });
    toast.success(t("Settings saved. The sidebar name updates after a restart."));
  };

  // Colour is applied and saved immediately so the user sees the change at once.
  const pickColor = (hex: string) => {
    if (!isHex(hex)) return;
    applyPrimary(hex);
    saveSettings({ primaryColor: hex });
    setCustomHex(hex);
    set("primaryColor", hex);
  };

  const resetColor = () => pickColor(DEFAULT_PRIMARY);

  const changeLanguage = (l: Language) => {
    setLanguage(l);
    set("language", l);
  };

  const run = async (key: string, fn: () => Promise<string | void>, done: string) => {
    setBusy(key);
    try {
      const result = await fn();
      toast.success(typeof result === "string" && result ? `${done}\n${result}` : done);
      setForm(getSettings());
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const current = getSettings();

  return (
    <>
      <PageHeader title={t("Backups & settings")} description={t("Appearance, business details, invoice defaults and backups.")} />

      <div className="grid gap-4 xl:grid-cols-2">
        <Card
          title={t("Appearance")}
          action={
            <Button size="sm" variant="ghost" onClick={resetColor}>
              {t("Reset colour")}
            </Button>
          }
        >
          <div className="space-y-5">
            <Field label={t("Language")} hint={t("Changes every screen and printed invoice labels. Urdu also switches the layout to right-to-left.")}>
              <Select value={lang} onChange={(e) => changeLanguage(e.target.value as Language)}>
                <option value="en">English</option>
                <option value="ur">اردو (Urdu)</option>
                <option value="roman">Roman Urdu (Urdu in English letters)</option>
              </Select>
            </Field>

            <div className="space-y-2">
              <span className="text-xs font-medium text-zinc-600">{t("Primary colour")}</span>
              <p className="text-xs text-zinc-400">{t("Used for buttons, the active menu item and charts.")}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                {PRESET_COLORS.map((c) => {
                  const selected = form.primaryColor.toLowerCase() === c.hex;
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      title={c.name}
                      aria-label={c.name}
                      onClick={() => pickColor(c.hex)}
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200 transition hover:scale-105"
                      style={{ background: c.hex }}
                    >
                      {selected && <Check size={16} className="text-white" />}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-3 pt-2">
                <input
                  type="color"
                  value={isHex(customHex) ? customHex : DEFAULT_PRIMARY}
                  onChange={(e) => pickColor(e.target.value)}
                  className="h-9 w-12 cursor-pointer rounded border border-zinc-200 bg-white p-1"
                  aria-label={t("Custom colour")}
                />
                <Input
                  value={customHex}
                  onChange={(e) => {
                    setCustomHex(e.target.value);
                    if (isHex(e.target.value)) pickColor(e.target.value);
                  }}
                  className="w-32 font-mono"
                  placeholder="#2563eb"
                />
              </div>
            </div>

            <div className="rounded-md border border-zinc-200 p-3">
              <div className="mb-2 text-xs text-zinc-500">{t("Preview")}</div>
              <div className="flex items-center gap-3">
                <Button variant="primary" size="sm">
                  {t("Primary button")}
                </Button>
                <span className="rounded-md bg-primary-soft px-3 py-1.5 text-sm font-medium text-primary">{t("Active menu")}</span>
              </div>
            </div>
          </div>
        </Card>

        <Card title={t("Business profile")} action={<Button size="sm" variant="primary" onClick={saveProfile}><Save size={13} /> {t("Save")}</Button>}>
          <div className="grid grid-cols-2 gap-4">
            <Field label={t("Business name")} className="col-span-2">
              <Input value={form.businessName} onChange={(e) => set("businessName", e.target.value)} />
            </Field>
            <Field label={t("Phone")}>
              <Input value={form.businessPhone} onChange={(e) => set("businessPhone", e.target.value)} />
            </Field>
            <Field label={t("Currency label")} hint={t("Shown before amounts, e.g. Rs or PKR")}>
              <Input value={form.currency} onChange={(e) => set("currency", e.target.value)} />
            </Field>
            <Field label={t("Address")} className="col-span-2">
              <Textarea value={form.businessAddress} onChange={(e) => set("businessAddress", e.target.value)} />
            </Field>
            <Field label={t("Default invoice paper")}>
              <Select value={form.printFormat} onChange={(e) => set("printFormat", e.target.value as PrintFormat)}>
                <option value="A4">A4</option>
                <option value="A5">A5</option>
                <option value="Thermal">{t("Thermal 80mm")}</option>
              </Select>
            </Field>
            <label className="flex items-end gap-2 pb-2 text-sm text-zinc-700">
              <input type="checkbox" className="h-4 w-4 accent-primary" checked={form.autoBackupOnClose} onChange={(e) => set("autoBackupOnClose", e.target.checked)} />
              {t("Save an Excel backup when the app closes (once a day)")}
            </label>
          </div>
        </Card>

        <Card title={t("Backups")}>
          <div className="space-y-3">
            <p className="text-sm text-zinc-600">
              {t("Backups are saved to {folder}. Each file has a timestamp, so an earlier backup is never overwritten.", { folder: "Documents/PrintPressPOS/Backups" })}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button variant="primary" className="h-10" disabled={!!busy} onClick={() => run("xlsx", exportExcelBackup, t("Excel backup saved"))}>
                <FileSpreadsheet size={15} /> {busy === "xlsx" ? t("Saving...") : t("Backup to Excel (.xlsx)")}
              </Button>
              <Button className="h-10" disabled={!!busy} onClick={() => run("csv", exportCsvBackup, t("CSV backup saved"))}>
                <Download size={15} /> {busy === "csv" ? t("Saving...") : t("Export CSV (ZIP)")}
              </Button>
            </div>
            <Button
              variant="ghost"
              className="w-full"
              onClick={() =>
                run(
                  "open",
                  async () => {
                    await openBackupsFolder();
                  },
                  t("Opened backups folder"),
                )
              }
            >
              <FolderOpen size={15} /> {t("Open backups folder")}
            </Button>
            <div className="rounded-md bg-zinc-50 p-3 text-xs text-zinc-600">
              <div>
                {t("Last automatic backup:")} <span className="font-medium text-zinc-900">{current.lastAutoBackup || t("never")}</span>
              </div>
              {current.lastBackupPath && <div className="mt-1 break-all font-mono text-[11px] text-zinc-500">{current.lastBackupPath}</div>}
            </div>
          </div>
        </Card>

        <Card title={t("Where your data lives")}>
          <div className="space-y-2 text-xs text-zinc-600">
            <p>{t("The database is in your user app-data folder, outside the program folder, so updating the app never deletes it.")}</p>
            <div className="break-all font-mono text-[11px] text-zinc-500">
              {t("Database:")} {paths?.db_path ?? t("unknown")}
            </div>
            <div className="break-all font-mono text-[11px] text-zinc-500">
              {t("Backups:")} {paths?.backups_dir ?? t("unknown")}
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
