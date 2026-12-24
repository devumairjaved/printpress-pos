import { useEffect, useMemo, useState } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getDb } from "./db/client";
import { Layout } from "./components/Layout";
import { ToastProvider, useToast, errorText } from "./lib/toast";
import { LangContext, currentLanguage, setLanguageNow, t, useT } from "./lib/i18n";
import type { Language } from "./lib/settings";
import { autoBackupIfNeeded } from "./services/backup";
import Dashboard from "./pages/Dashboard";
import Pos from "./pages/Pos";
import Orders from "./pages/Orders";
import OrderDetail from "./pages/OrderDetail";
import Customers from "./pages/Customers";
import CustomerLedger from "./pages/CustomerLedger";
import Products from "./pages/Products";
import Stock from "./pages/Stock";
import Finance from "./pages/Finance";
import Reports from "./pages/Reports";
import Settings from "./pages/Settings";

function Bootstrap() {
  const toast = useToast();
  const tr = useT();

  // Open the database (and run migrations) on launch.
  useEffect(() => {
    getDb().catch((e) => toast.error(tr("Could not open the database: {msg}", { msg: errorText(e) })));
    // Runs once on launch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast]);

  // Daily Excel backup when the app is closed (once per calendar day).
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    try {
      const win = getCurrentWindow();
      win
        .onCloseRequested(async (event) => {
          event.preventDefault();
          try {
            await autoBackupIfNeeded();
          } catch (e) {
            console.error("Auto backup failed", e);
          } finally {
            await win.destroy();
          }
        })
        .then((u) => (unlisten = u))
        .catch(() => undefined);
    } catch {
      // Not running inside the Tauri window (e.g. a plain browser preview).
    }
    return () => unlisten?.();
  }, []);

  return null;
}

export default function App() {
  const [lang, setLang] = useState<Language>(currentLanguage());

  const api = useMemo(
    () => ({
      lang,
      t,
      setLanguage: (l: Language) => {
        setLanguageNow(l);
        setLang(l);
      },
    }),
    [lang],
  );

  return (
    <LangContext.Provider value={api}>
      <ToastProvider>
        <HashRouter>
          <Bootstrap />
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="pos" element={<Pos />} />
              <Route path="orders" element={<Orders />} />
              <Route path="orders/:id" element={<OrderDetail />} />
              <Route path="customers" element={<Customers />} />
              <Route path="customers/:id" element={<CustomerLedger />} />
              <Route path="products" element={<Products />} />
              <Route path="stock" element={<Stock />} />
              <Route path="finance" element={<Finance />} />
              <Route path="reports" element={<Reports />} />
              <Route path="settings" element={<Settings />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </HashRouter>
      </ToastProvider>
    </LangContext.Provider>
  );
}
