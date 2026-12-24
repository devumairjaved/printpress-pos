import { createContext, useContext } from "react";
import { getSettings, saveSettings, type Language } from "./settings";
import { UR } from "./ur";
import { ROMAN } from "./roman";

/**
 * Translation helper. The English text itself is the key, so any string that
 * is missing from the Urdu dictionary simply shows in English.
 * Placeholders use {name}, e.g. t("Only {qty} in stock", { qty: 3 }).
 */
let current: Language = getSettings().language;

const DICTS: Partial<Record<Language, Record<string, string>>> = { ur: UR, roman: ROMAN };

export function currentLanguage(): Language {
  return current;
}

export function t(key: string, vars?: Record<string, string | number>): string {
  let s = DICTS[current]?.[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
  return s;
}

export function setLanguageNow(lang: Language) {
  current = lang;
  saveSettings({ language: lang });
  const root = document.documentElement;
  // Urdu uses the Nastaliq font and right-to-left layout. Roman Urdu is left-to-right Latin text.
  root.lang = lang === "ur" ? "ur" : "en";
  root.dir = lang === "ur" ? "rtl" : "ltr";
}

export interface LangApi {
  lang: Language;
  t: typeof t;
  setLanguage: (l: Language) => void;
}

export const LangContext = createContext<LangApi>({ lang: current, t, setLanguage: setLanguageNow });

/** Re-renders the component when the language changes. Returns the translator. */
export function useT(): typeof t {
  return useContext(LangContext).t;
}

export function useLang(): LangApi {
  return useContext(LangContext);
}
