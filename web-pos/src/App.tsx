import { useEffect, useMemo, useState } from "react";
import { HashRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import { getDb } from "./db/client";
import { Layout } from "./components/Layout";
import { ToastProvider, useToast, errorText } from "./lib/toast";
import { LangContext, currentLanguage, setLanguageNow, t, useT } from "./lib/i18n";
import type { Language } from "./lib/settings";
import { backupDue } from "./services/backup";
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
import Login from "./pages/Login";
import { CLOUD_ENABLED } from "./cloud/supabase";
import { useSession } from "./cloud/auth";

function Bootstrap() {
  const toast = useToast();
  const tr = useT();

  // Open the database (and run migrations) on launch, then remind about the daily backup.
  useEffect(() => {
    getDb()
      .then(() => {
        if (backupDue()) toast.error(tr("Today's backup has not been taken yet. Open Backups & Settings to take one."));
      })
      .catch((e) => toast.error(tr("Could not open the database: {msg}", { msg: errorText(e) })));
    // Runs once on launch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast]);

  return null;
}

/** Opens the New Order screen filled with an existing invoice. */
function OrderEdit() {
  const { id } = useParams();
  return <Pos editId={Number(id)} />;
}

/** With Supabase set up, the app opens only after login. Without it, the app opens straight away. */
function CloudGate({ children }: { children: React.ReactNode }) {
  const { ready, session } = useSession();
  const tr = useT();
  if (!CLOUD_ENABLED) return <>{children}</>;
  if (!ready) return <div className="p-10 text-sm text-zinc-500">{tr("Loading...")}</div>;
  if (!session) return <Login />;
  return <>{children}</>;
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
        <CloudGate>
        <HashRouter>
          <Bootstrap />
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="pos" element={<Pos />} />
              <Route path="orders" element={<Orders />} />
              <Route path="orders/:id" element={<OrderDetail />} />
              <Route path="orders/:id/edit" element={<OrderEdit />} />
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
        </CloudGate>
      </ToastProvider>
    </LangContext.Provider>
  );
}
