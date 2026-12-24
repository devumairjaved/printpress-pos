/**
 * Small preferences that are not business data. Stored in the webview's
 * localStorage, which lives in the app-data folder (survives updates).
 */
export type PrintFormat = "A4" | "A5" | "Thermal";
export type Language = "en" | "ur" | "roman";

export interface AppSettings {
  businessName: string;
  businessPhone: string;
  businessAddress: string;
  currency: string;
  printFormat: PrintFormat;
  autoBackupOnClose: boolean;
  lastAutoBackup: string; // YYYY-MM-DD
  lastBackupPath: string;
  primaryColor: string; // hex, e.g. #18181b
  language: Language;
}

const KEY = "printpress.settings";

export const DEFAULT_PRIMARY = "#18181b";

const DEFAULTS: AppSettings = {
  businessName: "Print Press",
  businessPhone: "",
  businessAddress: "",
  currency: "Rs",
  printFormat: "A4",
  autoBackupOnClose: true,
  lastAutoBackup: "",
  lastBackupPath: "",
  primaryColor: DEFAULT_PRIMARY,
  language: "en",
};

export function getSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<AppSettings>) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(patch: Partial<AppSettings>): AppSettings {
  const next = { ...getSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}
