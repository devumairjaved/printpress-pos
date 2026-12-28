import { DEFAULT_PRIMARY, getSettings } from "./settings";

/** Preset primary colours offered in Settings. */
export const PRESET_COLORS: { hex: string; name: string }[] = [
  { hex: "#2b7fff", name: "Blue" },
  { hex: "#171717", name: "Graphite" },
  { hex: "#059669", name: "Emerald" },
  { hex: "#7c3aed", name: "Violet" },
  { hex: "#e11d48", name: "Rose" },
  { hex: "#ea580c", name: "Orange" },
];

export function isHex(v: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(v);
}

/** Writes the primary colour into CSS variables used by the whole UI. */
export function applyPrimary(hex: string) {
  const color = isHex(hex) ? hex : DEFAULT_PRIMARY;
  const root = document.documentElement;
  root.style.setProperty("--primary", color);
  // Slightly darker for hover, mixed in CSS so it stays in sync with any colour.
  root.style.setProperty("--primary-hover", `color-mix(in srgb, ${color} 85%, black)`);
  // Readable text on top of the primary colour (white on dark colours, dark on light ones).
  root.style.setProperty("--primary-fg", isLight(color) ? "#0a0a0a" : "#ffffff");
  // Soft tint for selected / active backgrounds.
  root.style.setProperty("--primary-soft", `color-mix(in srgb, ${color} 10%, white)`);
}

function isLight(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 170;
}

/** Applies saved language direction and colour. Call before the first render. */
export function applyAppearance() {
  const s = getSettings();
  applyPrimary(s.primaryColor);
  const root = document.documentElement;
  root.lang = s.language === "ur" ? "ur" : "en";
  root.dir = s.language === "ur" ? "rtl" : "ltr";
}
